import { createECDH } from 'node:crypto';

const key = createECDH('prime256v1');
key.generateKeys();
process.stdout.write('VAPID_PUBLIC_KEY=' + key.getPublicKey().toString('base64url') + '\n');
process.stdout.write('VAPID_PRIVATE_KEY=' + key.getPrivateKey().toString('base64url') + '\n');
