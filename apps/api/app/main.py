import asyncio
import base64
import json
import logging
import os
import re
import secrets
import time
import uuid
from collections import OrderedDict, deque
from contextlib import asynccontextmanager, suppress
from typing import Literal

from fastapi import FastAPI, Header, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, ConfigDict, Field, field_validator

from .db import Database
from .escalation import check_session, deliver_outbox, digest, event, snapshot, tick
from .push import Push, allowed_endpoint

logger = logging.getLogger(__name__)
State = Literal['warming', 'green', 'moving', 'amber', 'red']
TOKEN_RE = re.compile(r'^[A-Za-z0-9_-]{24}$')


class Body(BaseModel):
    model_config = ConfigDict(extra='forbid', allow_inf_nan=False, str_strip_whitespace=True)


class SessionInput(Body):
    mode: Literal['sonar', 'mattress', 'synthetic']
    label: str = Field(default='Practice session', min_length=1, max_length=60)
    emergency: Literal['911', '112']
    lat: float | None = Field(default=None, ge=-90, le=90)
    lon: float | None = Field(default=None, ge=-180, le=180)


class Reading(Body):
    sequence: int = Field(ge=0, le=10_000_000)
    state: State
    rate: float | None = Field(default=None, ge=0, le=60)
    quality: float = Field(ge=0, le=1)
    gap_s: float | None = Field(default=None, ge=0, le=86400)
    reason: Literal['gap', 'rate'] | None = None


class EventInput(Reading):
    kind: Literal['red_enter', 'red_exit']


class Keys(Body):
    p256dh: str = Field(min_length=80, max_length=100)
    auth: str = Field(min_length=20, max_length=32)

    @field_validator('p256dh', 'auth')
    @classmethod
    def valid_key(cls, value, info):
        if not re.fullmatch(r'[A-Za-z0-9_-]+', value):
            raise ValueError('Invalid Web Push key encoding.')
        decoded = base64.urlsafe_b64decode(value + '=' * (-len(value) % 4))
        if info.field_name == 'p256dh' and (len(decoded) != 65 or decoded[0] != 4):
            raise ValueError('Expected an uncompressed P-256 key.')
        if info.field_name == 'auth' and len(decoded) != 16:
            raise ValueError('Expected a 16-byte authentication secret.')
        return value


class Subscription(Body):
    endpoint: str = Field(max_length=1024)
    keys: Keys

    @field_validator('endpoint')
    @classmethod
    def valid_endpoint(cls, value):
        if not allowed_endpoint(value):
            raise ValueError('Unsupported browser push endpoint.')
        return value


class LabMark(Body):
    kind: Literal['breath', 'hold_start', 'rollover']
    observed_at: float


class LabSummary(Body):
    duration: float = Field(ge=0, le=43_200)
    precision: float | None = Field(default=None, ge=0, le=1)
    recall: float | None = Field(default=None, ge=0, le=1)
    rateMae: float | None = Field(default=None, ge=0, le=60)
    holdCount: int = Field(ge=0, le=10_000)
    holdsCaught: int = Field(ge=0, le=10_000)
    holdLatency: float | None = Field(default=None, ge=-10, le=5)
    rolloverCount: int = Field(ge=0, le=10_000)
    rolloverReds: int = Field(ge=0, le=10_000)
    falseRedsPerHour: float = Field(ge=0, le=100_000)
    amberPercent: float = Field(ge=0, le=100)


class RateLimits:
    def __init__(self):
        self.buckets = OrderedDict()

    def check(self, key, now, limit):
        bucket = self.buckets.setdefault(key, deque())
        self.buckets.move_to_end(key)
        while bucket and now - bucket[0] >= 60:
            bucket.popleft()
        if len(bucket) >= limit:
            raise HTTPException(429, 'Too many requests.')
        bucket.append(now)
        while len(self.buckets) > 4096:
            self.buckets.popitem(last=False)


def make_app(database=None, push=None, clock=time.time, background=True):
    database = database or Database()
    push = push or Push()
    limits = RateLimits()

    async def step_loop():
        while True:
            try:
                await tick(database, clock())
            except Exception:
                logger.exception('Watchdog tick failed')
            await asyncio.sleep(2)

    async def push_loop():
        while True:
            try:
                await deliver_outbox(database, push, clock)
            except Exception:
                logger.exception('Notification delivery failed')
            await asyncio.sleep(1)

    @asynccontextmanager
    async def lifespan(_app):
        await database.start()
        tasks = [asyncio.create_task(step_loop()), asyncio.create_task(push_loop())] if background else []
        try:
            yield
        finally:
            for task in tasks:
                task.cancel()
            for task in tasks:
                with suppress(asyncio.CancelledError):
                    await task
            await database.close()

    app = FastAPI(title='Nightshift', lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)
    origins = [item.strip() for item in os.getenv('WEB_ORIGIN', 'http://localhost:5173,http://localhost:4173').split(',') if item.strip()]
    app.add_middleware(
        CORSMiddleware, allow_origins=origins, allow_methods=['GET', 'POST'],
        allow_headers=['Authorization', 'Content-Type'], max_age=600,
    )

    @app.middleware('http')
    async def private_responses(request: Request, call_next):
        length = request.headers.get('content-length', '0')
        if not length.isdecimal() or int(length) > 16_384:
            from fastapi.responses import JSONResponse
            return JSONResponse({'detail': 'Request size exceeds limit.'}, status_code=413)
        if request.method == 'POST' and 'transfer-encoding' in request.headers:
            from fastapi.responses import JSONResponse
            return JSONResponse({'detail': 'Content-Length required.'}, status_code=411)
        response = await call_next(request)
        response.headers['Cache-Control'] = 'no-store'
        response.headers['Referrer-Policy'] = 'no-referrer'
        response.headers['X-Content-Type-Options'] = 'nosniff'
        return response

    async def auth(connection, authorization, roles, session_id=None):
        token = (authorization or '').removeprefix('Bearer ')
        if not authorization or not authorization.startswith('Bearer ') or not TOKEN_RE.fullmatch(token):
            raise HTTPException(403, 'Invalid capability.')
        hashed = digest(token)
        row = await connection.one(
            'SELECT * FROM sessions WHERE monitor_token=$1 OR watch_token=$1 OR contact_token=$1', hashed,
        )
        if row is None or (session_id is not None and row['id'] != session_id):
            raise HTTPException(403, 'Invalid capability.')
        role = next(name for name in ('monitor', 'watch', 'contact') if secrets.compare_digest(row[f'{name}_token'], hashed))
        if role not in roles:
            raise HTTPException(403, 'Invalid capability.')
        limits.check(hashed, clock(), 180)
        return row, role

    def active(row):
        if row['ended_at'] is not None:
            raise HTTPException(409, 'Session ended.')

    @app.get('/healthz')
    async def health():
        async with database.transaction() as connection:
            await connection.one('SELECT 1')
        return {'status': 'ok', 'push': push.configured}

    @app.post('/sessions', status_code=201)
    async def create(body: SessionInput, request: Request):
        ip = request.client.host if request.client else 'unknown'
        limits.check('create:' + ip, clock(), 12)
        if (body.lat is None) != (body.lon is None):
            raise HTTPException(422, 'Provide both coordinates.')
        if body.mode == 'synthetic' and body.lat is not None:
            raise HTTPException(422, 'Synthetic tests do not use location.')
        tokens = {name: secrets.token_urlsafe(18) for name in ('monitor', 'watch', 'contact')}
        session_id = str(uuid.uuid4())
        async with database.transaction() as connection:
            await connection.execute(
                '''INSERT INTO sessions(id,created_at,mode,label,emergency,monitor_token,watch_token,contact_token,lat,lon)
                   VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)''',
                session_id, clock(), body.mode, body.label, body.emergency,
                *(digest(tokens[name]) for name in ('monitor', 'watch', 'contact')), body.lat, body.lon,
            )
        return {'id': session_id, 'tokens': tokens, 'push_ready': push.configured}

    @app.post('/sessions/{session_id}/contacts', status_code=201)
    async def subscribe(session_id: str, body: Subscription, authorization: str | None = Header(default=None)):
        async with database.transaction() as connection:
            row, role = await auth(connection, authorization, {'contact', 'watch'}, session_id)
            active(row)
            if not push.configured:
                raise HTTPException(503, 'Push credentials are missing on the server.')
            count = await connection.one('SELECT COUNT(*) AS total FROM contacts WHERE session_id=$1', row['id'])
            existing = await connection.one('SELECT role FROM contacts WHERE session_id=$1 AND endpoint=$2', session_id, body.endpoint)
            if existing and existing['role'] != ('caretaker' if role == 'watch' else 'contact'):
                raise HTTPException(409, 'This browser is already subscribed with another role.')
            if count['total'] >= 12 and existing is None:
                raise HTTPException(409, 'Session has reached its subscription limit.')
            await connection.execute(
                '''INSERT INTO contacts(id,session_id,role,endpoint,subscription) VALUES($1,$2,$3,$4,$5)
                   ON CONFLICT(session_id,endpoint) DO UPDATE SET subscription=excluded.subscription''',
                uuid.uuid4().hex, row['id'], 'caretaker' if role == 'watch' else 'contact',
                body.endpoint, body.model_dump_json(),
            )
        return {'subscribed': True}

    @app.get('/session')
    async def session(authorization: str | None = Header(default=None)):
        async with database.transaction() as connection:
            row, role = await auth(connection, authorization, {'monitor', 'watch', 'contact'})
            result = {'session_id': row['id'], 'label': row['label'], 'emergency': row['emergency'], 'mode': row['mode']}
            if role != 'contact':
                result = snapshot(row)
            result.update({'role': role, 'vapid_public_key': push.public_key if push.configured else None})
            return result

    async def update_reading(body, authorization, heartbeat):
        if (body.state == 'red') != (body.reason is not None):
            raise HTTPException(422, 'Only a red reading has a reason.')
        now = clock()
        async with database.transaction() as connection:
            row, _ = await auth(connection, authorization, {'monitor'})
            active(row)
            if row['started_at'] is None and not heartbeat:
                raise HTTPException(409, 'A heartbeat must start the session.')
            # Red edges can arrive before an earlier heartbeat. A heartbeat then refreshes
            # liveness but cannot overwrite a newer state or cancel a newer incident.
            started_at = row['started_at'] if row['started_at'] is not None else now
            if heartbeat and row['offline']:
                await event(connection, row, now, 'monitor_back')
            if heartbeat:
                await connection.execute(
                    'UPDATE sessions SET started_at=$2,last_seen=$3,offline=0 WHERE id=$1',
                    row['id'], started_at, now,
                )
            if body.sequence > row['sequence']:
                entering_red = body.state == 'red' and row['state'] != 'red'
                leaving_red = body.state != 'red' and row['state'] == 'red'
                entering_amber = body.state == 'amber' and row['state'] != 'amber'
                if entering_red or leaving_red:
                    await event(connection, row, now, 'red_enter' if entering_red else 'red_exit', reason=body.reason)
                same_incident = (
                    entering_red and row['alarm_level'] == 2 and not row['acknowledged']
                    and row['red_since'] is not None and now - row['red_since'] <= 60
                )
                new_incident = entering_red and not same_incident
                incident = uuid.uuid4().hex if new_incident else row['incident']
                await connection.execute(
                    '''UPDATE sessions SET state=$2,reason=$3,rate=$4,quality=$5,gap_s=$6,sequence=$7,
                       incident=$8,red_since=$9,alarm_level=$10,acknowledged=$11,amber_since=$12,amber_sent=$13
                       WHERE id=$1''',
                    row['id'], body.state, body.reason, body.rate, body.quality, body.gap_s, body.sequence,
                    incident, now if new_incident else row['red_since'], 0 if new_incident else row['alarm_level'],
                    0 if new_incident else row['acknowledged'], now if entering_amber else row['amber_since'],
                    0 if entering_amber else row['amber_sent'],
                )
            current = await connection.one('SELECT * FROM sessions WHERE id=$1', row['id'])
            if heartbeat and (current['downsampled_at'] is None or now - current['downsampled_at'] >= 30):
                await connection.execute(
                    'INSERT INTO heartbeats(session_id,ts,state,rate,quality,gap_s) VALUES($1,$2,$3,$4,$5,$6)',
                    row['id'], now, current['state'], current['rate'], current['quality'], current['gap_s'],
                )
                await connection.execute('UPDATE sessions SET downsampled_at=$2 WHERE id=$1', row['id'], now)
            await check_session(connection, current, now)
        return {'accepted': True, 'server_time': now}

    @app.post('/heartbeat')
    async def heartbeat(body: Reading, authorization: str | None = Header(default=None)):
        return await update_reading(body, authorization, heartbeat=True)

    @app.post('/events')
    async def transition(body: EventInput, authorization: str | None = Header(default=None)):
        if (body.kind == 'red_enter') != (body.state == 'red'):
            raise HTTPException(422, 'Transition does not match state.')
        return await update_reading(body, authorization, heartbeat=False)

    @app.post('/ack')
    async def acknowledge(authorization: str | None = Header(default=None)):
        now = clock()
        async with database.transaction() as connection:
            row, role = await auth(connection, authorization, {'monitor', 'watch'})
            active(row)
            if row['acknowledged'] and now < row['snooze_until']:
                return {'acknowledged': True, 'until': row['snooze_until']}
            await connection.execute('UPDATE sessions SET acknowledged=1,snooze_until=$2 WHERE id=$1', row['id'], now + 60)
            await event(connection, row, now, 'ack', role=role)
        return {'acknowledged': True, 'until': now + 60}

    @app.post('/sessions/{session_id}/end')
    async def end(session_id: str, authorization: str | None = Header(default=None)):
        async with database.transaction() as connection:
            row, _ = await auth(connection, authorization, {'monitor'}, session_id)
            if row['ended_at'] is None:
                await connection.execute('UPDATE sessions SET ended_at=$2 WHERE id=$1', session_id, clock())
        return {'ended': True}

    @app.get('/watch/stream')
    @app.get('/watch/{token}/stream', include_in_schema=False)
    async def watch(request: Request, token: str | None = None, authorization: str | None = Header(default=None)):
        capability = authorization or (f'Bearer {token}' if token else None)
        async with database.transaction() as connection:
            row, _ = await auth(connection, capability, {'watch'})
        session_id = row['id']

        async def stream():
            until = time.monotonic() + 55
            while time.monotonic() < until and not await request.is_disconnected():
                async with database.transaction() as connection:
                    current = await connection.one('SELECT * FROM sessions WHERE id=$1', session_id)
                    events = await connection.fetch(
                        'SELECT ts,kind,payload FROM events WHERE session_id=$1 ORDER BY ts DESC,id DESC LIMIT 30',
                        session_id,
                    )
                if current is None:
                    break
                public_events = [{**entry, 'payload': json.loads(entry['payload'])} for entry in events if not entry['kind'].startswith('lab_')]
                yield 'data: ' + json.dumps({**snapshot(current), 'events': public_events}) + '\n\n'
                if current['ended_at'] is not None:
                    break
                await asyncio.sleep(2)
        return StreamingResponse(stream(), media_type='text/event-stream', headers={'X-Accel-Buffering': 'no'})

    @app.get('/lab/time')
    async def lab_time(authorization: str | None = Header(default=None)):
        async with database.transaction() as connection:
            await auth(connection, authorization, {'monitor', 'watch'})
        return {'server_time': clock()}

    @app.post('/lab/marks', status_code=201)
    async def lab_mark(body: LabMark, authorization: str | None = Header(default=None)):
        now = clock()
        async with database.transaction() as connection:
            row, _ = await auth(connection, authorization, {'monitor', 'watch'})
            active(row)
            if row['started_at'] is None or not row['started_at'] - 2 <= body.observed_at <= now + 2:
                raise HTTPException(409, 'Sync the observer clock and start the monitor.')
            await event(connection, row, body.observed_at, 'lab_' + body.kind)
        return {'accepted': True}

    @app.post('/lab/report', status_code=201)
    async def lab_report(body: LabSummary, authorization: str | None = Header(default=None)):
        if body.holdsCaught > body.holdCount or body.rolloverReds > body.rolloverCount:
            raise HTTPException(422, 'Metrics exceed the number of marked events.')
        async with database.transaction() as connection:
            row, _ = await auth(connection, authorization, {'monitor'})
            await event(connection, row, clock(), 'lab_report', **body.model_dump())
        return {'accepted': True}

    @app.get('/sessions/{session_id}/report')
    async def report(session_id: str, authorization: str | None = Header(default=None)):
        async with database.transaction() as connection:
            row, _ = await auth(connection, authorization, {'monitor', 'watch'}, session_id)
            points = await connection.fetch('SELECT ts,state,rate,quality,gap_s FROM heartbeats WHERE session_id=$1 ORDER BY ts', session_id)
            events = await connection.fetch('SELECT ts,kind,payload FROM events WHERE session_id=$1 ORDER BY ts,id', session_id)
        events = [{**item, 'payload': json.loads(item['payload'])} for item in events]
        metrics = next((item['payload'] for item in reversed(events) if item['kind'] == 'lab_report'), None)
        return {'session': snapshot(row), 'heartbeats': points, 'events': events, 'metrics': metrics}

    return app


app = make_app()
