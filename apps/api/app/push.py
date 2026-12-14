import asyncio
import json
import os
from urllib.parse import urlsplit

FIREFOX_PUSH = 'updates.push.services.mozilla.com'
PUSH_HOSTS = {'fcm.googleapis.com', FIREFOX_PUSH, 'web.push.apple.com'}


def allowed_endpoint(endpoint):
    try:
        url = urlsplit(endpoint)
        host = url.hostname or ''
        return (
            url.scheme == 'https' and url.username is None and url.password is None
            and url.port in (None, 443) and not url.fragment and bool(url.path.strip('/'))
            and (host in PUSH_HOSTS or host.endswith('.notify.windows.com'))
        )
    except ValueError:
        return False


class NoRedirectSession:
    def post(self, *args, **kwargs):
        import requests
        return requests.post(*args, allow_redirects=False, **kwargs)


class Push:
    def __init__(self):
        self.public_key = os.getenv('VAPID_PUBLIC_KEY')
        self.private_key = os.getenv('VAPID_PRIVATE_KEY')
        self.subject = os.getenv('VAPID_SUBJECT')

    @property
    def configured(self):
        return bool(self.public_key and self.private_key and self.subject)

    async def send(self, subscription, payload):
        if not self.configured or not allowed_endpoint(subscription['endpoint']):
            return 'permanent'
        return await asyncio.to_thread(self._send, subscription, payload)

    def _send(self, subscription, payload):
        import requests
        from pywebpush import webpush, WebPushException

        try:
            response = webpush(
                subscription_info=subscription, data=json.dumps(payload),
                vapid_private_key=self.private_key, vapid_claims={'sub': self.subject},
                ttl=45, timeout=4, requests_session=NoRedirectSession(),
                headers={'Urgency': 'high'},
            )
            return 'sent' if 200 <= response.status_code < 300 else 'permanent'
        except (ValueError, TypeError):
            return 'permanent'
        except WebPushException as error:
            status = error.response.status_code if error.response is not None else 503
            if status in (404, 410):
                return 'gone'
            return 'retry' if status >= 500 or status == 429 else 'permanent'
        except requests.RequestException:
            return 'retry'
