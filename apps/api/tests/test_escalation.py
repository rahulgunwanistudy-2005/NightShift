import base64
import os
from dataclasses import dataclass

import pytest
from fastapi.testclient import TestClient

from app.db import Database
from app.escalation import deliver_outbox, tick
from app.main import make_app


@dataclass
class Clock:
    now: float = 1_000_000.0

    def __call__(self):
        return self.now


class Push:
    public_key = 'test-key'
    configured = True

    def __init__(self):
        self.sent = []

    async def send(self, subscription, payload):
        self.sent.append((subscription['endpoint'], payload))
        return 'sent'


def header(token):
    return {'Authorization': 'Bearer ' + token}


def setup(client, mode='sonar'):
    location = {} if mode == 'synthetic' else {'lat': 26.91, 'lon': 75.79}
    response = client.post('/sessions', json={'mode': mode, 'emergency': '112', 'label': 'Bench', **location})
    assert response.status_code == 201
    session = response.json()
    for role in ('watch', 'contact'):
        subscription = {
            'endpoint': 'https://fcm.googleapis.com/fcm/send/' + role,
            'keys': {
                'p256dh': base64.urlsafe_b64encode(b'\x04' + b'A' * 64).rstrip(b'=').decode(),
                'auth': base64.urlsafe_b64encode(b'A' * 16).rstrip(b'=').decode(),
            },
        }
        saved = client.post(f"/sessions/{session['id']}/contacts", json=subscription, headers=header(session['tokens'][role]))
        assert saved.status_code == 201
    return session


def beat(client, session, sequence, state='red'):
    payload = {'sequence': sequence, 'state': state, 'quality': 0.85, 'gap_s': 10.15, 'rate': 15}
    if state == 'red':
        payload['reason'] = 'gap'
    result = client.post('/heartbeat', json=payload, headers=header(session['tokens']['monitor']))
    assert result.status_code == 200
    return result.json()


def report(client, session):
    result = client.get(f"/sessions/{session['id']}/report", headers=header(session['tokens']['watch']))
    assert result.status_code == 200
    return result.json()


def drain(client, database, push, clock):
    client.portal.call(tick, database, clock())
    client.portal.call(deliver_outbox, database, push, clock)


@pytest.fixture
def services(tmp_path):
    database = Database(f"sqlite:///{tmp_path / 'sessions.sqlite3'}")
    return database, Push(), Clock()


def test_immediate_caretaker_then_contact_at_sixty_seconds(services):
    database, push, clock = services
    with TestClient(make_app(database, push, clock, False)) as client:
        session = setup(client)
        started = clock.now
        beat(client, session, 0)
        drain(client, database, push, clock)
        assert [payload['kind'] for _, payload in push.sent] == ['red']
        assert 'location' not in push.sent[0][1]
        for i, elapsed in enumerate((20, 40, 59, 60), 1):
            clock.now = started + elapsed
            beat(client, session, i)
            drain(client, database, push, clock)
            assert len(push.sent) == (2 if elapsed == 60 else 1)
        assert push.sent[1][1]['location'].endswith('26.91000,75.79000')
        assert sum(event['kind'] == 'escalated_l3' for event in report(client, session)['events']) == 1


def test_ack_prevents_third_level_and_duplicate_alerts(services):
    database, push, clock = services
    with TestClient(make_app(database, push, clock, False)) as client:
        session = setup(client)
        beat(client, session, 0)
        drain(client, database, push, clock)
        assert client.post('/ack', headers=header(session['tokens']['watch'])).status_code == 200
        for sequence in range(1, 6):
            clock.now += 20
            beat(client, session, sequence)
            drain(client, database, push, clock)
        assert len(push.sent) == 1
        assert report(client, session)['session']['acknowledged']
        beat(client, session, 6, 'green')
        beat(client, session, 7)
        drain(client, database, push, clock)
        assert [payload['kind'] for _, payload in push.sent] == ['red', 'red']


def test_synthetic_session_marks_pushes_and_omits_emergency_details(services):
    database, push, clock = services
    with TestClient(make_app(database, push, clock, False)) as client:
        assert client.post('/sessions', json={'mode': 'synthetic', 'emergency': '112', 'lat': 0, 'lon': 0}).status_code == 422
        session = setup(client, 'synthetic')
        assert client.get('/session', headers=header(session['tokens']['contact'])).json()['mode'] == 'synthetic'
        beat(client, session, 0)
        drain(client, database, push, clock)
        for sequence in range(1, 4):
            clock.now += 20
            beat(client, session, sequence)
            drain(client, database, push, clock)
        assert [payload['kind'] for _, payload in push.sent] == ['red', 'contact']
        for _, payload in push.sent:
            assert payload['synthetic'] is True and payload['title'].startswith('Test alert:')
            assert 'emergency' not in payload and 'location' not in payload


def test_watchdog_at_thirty_seconds_and_recovery(services):
    database, push, clock = services
    with TestClient(make_app(database, push, clock, False)) as client:
        session = setup(client)
        beat(client, session, 0, 'green')
        clock.now += 29
        drain(client, database, push, clock)
        assert not push.sent
        clock.now += 1
        drain(client, database, push, clock)
        drain(client, database, push, clock)
        assert [payload['kind'] for _, payload in push.sent] == ['monitor_offline']
        assert report(client, session)['session']['offline']
        beat(client, session, 1, 'green')
        assert not report(client, session)['session']['offline']
        assert 'monitor_back' in {event['kind'] for event in report(client, session)['events']}


def test_restart_resumes_outbox_and_ladder(services, tmp_path):
    database, push, clock = services
    with TestClient(make_app(database, push, clock, False)) as client:
        session = setup(client)
        beat(client, session, 0)
        assert not push.sent
    database = Database(f"sqlite:///{tmp_path / 'sessions.sqlite3'}")
    with TestClient(make_app(database, push, clock, False)) as client:
        clock.now += 15
        drain(client, database, push, clock)
        assert [payload['kind'] for _, payload in push.sent] == ['red']
        for i in range(1, 4):
            clock.now += 15
            beat(client, session, i)
        drain(client, database, push, clock)
        assert [payload['kind'] for _, payload in push.sent] == ['red', 'contact']


def test_wrong_roles_and_stale_update(services):
    database, push, clock = services
    with TestClient(make_app(database, push, clock, False)) as client:
        session = setup(client)
        assert client.post('/ack', headers=header(session['tokens']['contact'])).status_code == 403
        assert client.get('/session', headers=header('x' * 24)).status_code == 403
        assert client.post('/heartbeat', headers=header(session['tokens']['watch']), json={
            'sequence': 0, 'state': 'warming', 'quality': 0.0,
        }).status_code == 403
        beat(client, session, 2, 'green')
        beat(client, session, 1)
        assert report(client, session)['session']['state'] == 'green'


def test_forged_endpoint_is_rejected_and_observer_taps_are_recorded(services):
    database, push, clock = services
    with TestClient(make_app(database, push, clock, False)) as client:
        session = setup(client)
        body = {'endpoint': 'https://fcm.googleapis.com@127.0.0.1/foo', 'keys': {
            'p256dh': base64.urlsafe_b64encode(b'\x04' + b'A' * 64).rstrip(b'=').decode(),
            'auth': base64.urlsafe_b64encode(b'A' * 16).rstrip(b'=').decode(),
        }}
        assert client.post(f"/sessions/{session['id']}/contacts", json=body, headers=header(session['tokens']['watch'])).status_code == 422
        beat(client, session, 0, 'green')
        result = client.post('/lab/marks', json={'kind': 'hold_start', 'observed_at': clock()}, headers=header(session['tokens']['watch']))
        assert result.status_code == 201
        assert 'lab_hold_start' in {event['kind'] for event in report(client, session)['events']}


def test_red_reentry_within_the_first_minute_keeps_original_deadline(services):
    database, push, clock = services
    with TestClient(make_app(database, push, clock, False)) as client:
        session = setup(client)
        beat(client, session, 0)
        drain(client, database, push, clock)
        clock.now += 20
        beat(client, session, 1, 'green')
        clock.now += 20
        beat(client, session, 2)
        drain(client, database, push, clock)
        assert [payload['kind'] for _, payload in push.sent] == ['red']
        clock.now += 20
        beat(client, session, 3)
        drain(client, database, push, clock)
        assert [payload['kind'] for _, payload in push.sent] == ['red', 'contact']


def test_caretaker_stream_is_role_limited_and_reports_ended_session(services):
    database, push, clock = services
    with TestClient(make_app(database, push, clock, False)) as client:
        session = setup(client)
        beat(client, session, 0, 'green')
        ended = client.post(f"/sessions/{session['id']}/end", headers=header(session['tokens']['monitor']))
        assert ended.status_code == 200
        assert client.get('/watch/stream', headers=header(session['tokens']['contact'])).status_code == 403
        response = client.get('/watch/stream', headers=header(session['tokens']['watch']))
        assert response.headers['content-type'].startswith('text/event-stream')
        assert '"ended_at": 1000000.0' in response.text


@pytest.mark.skipif(not os.getenv('NIGHTSHIFT_TEST_DATABASE_URL'), reason='PostgreSQL test service unavailable')
def test_postgres_round_trip():
    database = Database(os.environ['NIGHTSHIFT_TEST_DATABASE_URL'])
    push, clock = Push(), Clock(now=2_000_000)
    with TestClient(make_app(database, push, clock, False)) as client:
        session = setup(client)
        beat(client, session, 0)
        drain(client, database, push, clock)
        assert 'escalated_l2' in {event['kind'] for event in report(client, session)['events']}
        assert push.sent[0][1]['kind'] == 'red'
