import asyncio
import hashlib
import json
import logging
import uuid


logger = logging.getLogger(__name__)


def digest(token):
    return hashlib.sha256(token.encode()).hexdigest()


def snapshot(row):
    return {
        'session_id': row['id'], 'label': row['label'], 'mode': row['mode'],
        'state': row['state'], 'rate': row['rate'], 'quality': row['quality'], 'gap_s': row['gap_s'],
        'reason': row['reason'], 'offline': bool(row['offline']), 'started_at': row['started_at'],
        'last_seen': row['last_seen'], 'ended_at': row['ended_at'], 'emergency': row['emergency'],
        'acknowledged': bool(row['acknowledged']), 'red_since': row['red_since'],
    }


async def event(db, row, now, kind, **payload):
    await db.execute(
        'INSERT INTO events(id, session_id, ts, kind, payload) VALUES($1,$2,$3,$4,$5)',
        uuid.uuid4().hex, row['id'], now, kind, json.dumps(payload),
    )


def message(row, kind):
    detail = {
        'red': ('Breathing signal crossed a threshold', 'The monitor detected a long gap or a slow rate. Check in person.'),
        'contact': ('Caretaker has not acknowledged', 'The last available breathing signal crossed a threshold. Check in person.'),
        'monitor_offline': ('Nightshift stopped receiving readings', 'The monitoring phone may be offline, closed, or unable to read its sensor. Check in person.'),
        'amber_persistent': ('Breathing signal is still unclear', 'Check in person and reposition the sensor during a test.'),
    }
    title, body = detail[kind]
    if row['mode'] == 'synthetic':
        return {
            'session_id': row['id'], 'kind': kind, 'title': f'Test alert: {title}',
            'body': 'Generated signal for a Nightshift test. No emergency response is needed.',
            'synthetic': True,
        }
    data = {
        'session_id': row['id'], 'kind': kind, 'title': title,
        'body': f"{row['label']}: {body}", 'emergency': row['emergency'],
    }
    if kind == 'contact' and row['lat'] is not None and row['lon'] is not None:
        data['location'] = f"https://maps.google.com/?q={row['lat']:.5f},{row['lon']:.5f}"
    return data


async def enqueue(db, row, now, kind, role, incident=None):
    contacts = await db.fetch('SELECT * FROM contacts WHERE session_id=$1 AND role=$2', row['id'], role)
    for contact in contacts:
        await db.execute(
            '''INSERT INTO outbox(id,session_id,kind,incident,subscription,endpoint,payload,due_at)
               VALUES($1,$2,$3,$4,$5,$6,$7,$8)''',
            uuid.uuid4().hex, row['id'], kind, incident, contact['subscription'], contact['endpoint'],
            json.dumps(message(row, kind)), now,
        )
    return len(contacts)


async def check_session(db, row, now):
    if row['ended_at'] is not None or row['started_at'] is None:
        return
    last_seen = row['last_seen'] if row['last_seen'] is not None else row['started_at']
    stale = now - last_seen >= 30
    if stale and not row['offline']:
        await db.execute('UPDATE sessions SET offline=1 WHERE id=$1', row['id'])
        count = await enqueue(db, row, now, 'monitor_offline', 'caretaker')
        await event(db, row, now, 'monitor_offline', recipients=count)
    if stale:
        return

    if row['state'] == 'red' and not row['acknowledged'] and now >= row['snooze_until']:
        if row['alarm_level'] == 0:
            await db.execute('UPDATE sessions SET alarm_level=2, red_since=$2 WHERE id=$1', row['id'], now)
            count = await enqueue(db, row, now, 'red', 'caretaker', row['incident'])
            await event(db, row, now, 'escalated_l2', recipients=count, reason=row['reason'])
        elif row['alarm_level'] == 2 and now - row['red_since'] >= 60:
            await db.execute('UPDATE sessions SET alarm_level=3 WHERE id=$1', row['id'])
            count = await enqueue(db, row, now, 'contact', 'contact', row['incident'])
            await event(db, row, now, 'escalated_l3', recipients=count, sms='disabled')
    if row['state'] == 'amber' and not row['amber_sent'] and now - row['amber_since'] >= 120:
        await db.execute('UPDATE sessions SET amber_sent=1 WHERE id=$1', row['id'])
        count = await enqueue(db, row, now, 'amber_persistent', 'caretaker')
        await event(db, row, now, 'amber_persistent', recipients=count)


async def tick(database, now):
    async with database.transaction() as connection:
        sessions = await connection.fetch('SELECT * FROM sessions WHERE ended_at IS NULL AND started_at IS NOT NULL')
        for row in sessions:
            if now - row['started_at'] >= 12 * 3600:
                await connection.execute('UPDATE sessions SET ended_at=$2 WHERE id=$1', row['id'], now)
                continue
            await check_session(connection, row, now)
        await connection.execute('DELETE FROM sessions WHERE created_at < $1', now - 7 * 24 * 3600)


async def deliver_outbox(database, push, clock):
    now = clock()
    queued = []
    async with database.transaction() as connection:
        candidates = await connection.fetch(
            'SELECT * FROM outbox WHERE done_at IS NULL AND due_at <= $1 ORDER BY due_at LIMIT 24', now,
        )
        for item in candidates:
            row = await connection.one('SELECT * FROM sessions WHERE id=$1', item['session_id'])
            active = row and row['ended_at'] is None
            still_relevant = (
                item['kind'] in ('red', 'contact') and row['state'] == 'red' and not row['offline']
                and not row['acknowledged'] and item['incident'] == row['incident']
                or item['kind'] == 'monitor_offline' and row['offline']
                or item['kind'] == 'amber_persistent' and row['state'] == 'amber' and not row['offline']
            ) if active else False
            if not still_relevant:
                await connection.execute('UPDATE outbox SET done_at=$2 WHERE id=$1', item['id'], now)
                continue
            # A lease lets a later process resume pending work after a crash.
            await connection.execute('UPDATE outbox SET due_at=$2, attempts=attempts+1 WHERE id=$1', item['id'], now + 30)
            queued.append(item)

    async def send(item):
        try:
            result = await push.send(json.loads(item['subscription']), json.loads(item['payload']))
        except Exception:
            logger.exception('Push provider error')
            result = 'retry'
        async with database.transaction() as connection:
            if result == 'retry' and item['attempts'] < 2:
                await connection.execute('UPDATE outbox SET due_at=$2 WHERE id=$1', item['id'], clock() + 2 ** (item['attempts'] + 1))
                return
            await connection.execute('UPDATE outbox SET done_at=$2 WHERE id=$1', item['id'], clock())
            if result == 'gone':
                await connection.execute('DELETE FROM contacts WHERE session_id=$1 AND endpoint=$2', item['session_id'], item['endpoint'])
            await event(connection, {'id': item['session_id']}, clock(), 'push_result', delivery=result, notification=item['kind'])

    await asyncio.gather(*(send(item) for item in queued))
