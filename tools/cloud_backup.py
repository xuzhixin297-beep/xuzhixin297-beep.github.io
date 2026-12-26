"""Manual GitHub export and offline Windows import. No restore SQL is executed."""
import argparse
import base64
import hashlib
import os
from pathlib import Path
import ssl
import subprocess as sp
import sys
import tempfile
from contextlib import contextmanager
from datetime import datetime, timezone
from urllib.parse import urlsplit, unquote

import db_backup as db

HOST = 'aws-0-ap-northeast-1.pooler.supabase.com'
CA_HASH = '700723581420dd1ac98fd7e9ac529f0ef210eadcaf87fc868a3ad7d114c2f3b7'
LIBRARY = {'public.library_' + t for t in ('entries', 'analyses', 'analysis_inputs', 'images')}


def digest(path):
    with path.open('rb') as f:
        return hashlib.file_digest(f, 'sha256').hexdigest()


def credentials(uri):
    u = urlsplit(uri)
    if (u.scheme not in ('postgres', 'postgresql') or u.hostname != HOST or u.port != 5432
            or u.username != 'postgres.' + db.PROJECT or not u.password or u.path != '/postgres'
            or u.query not in ('', 'sslmode=require', 'sslmode=verify-full') or u.fragment):
        raise ValueError('Unexpected database URI')
    return unquote(u.password, errors='strict')


def seal(restore, archive, cert, output):
    if not LIBRARY.issubset(db.inspect_archive(restore, archive)):
        raise ValueError('Missing library table data')
    pending = archive.with_suffix('.tmp')
    sp.run(['openssl', 'cms', '-encrypt', '-binary', '-aes-256-gcm', '-outform', 'DER',
            '-in', archive, '-out', pending, '-recip', cert, '-keyopt', 'rsa_padding_mode:oaep',
            '-keyopt', 'rsa_oaep_md:sha256'], check=True)
    if pending.stat().st_size <= archive.stat().st_size:
        raise ValueError('Invalid envelope size')
    pending.rename(output)


@contextmanager
def preflight(stage):
    # Only literal stage names may reach the public Actions log.
    try:
        yield
    except (ValueError, KeyError, sp.CalledProcessError):
        print('Backup check failed: ' + stage, flush=True)
        raise


def dump_failure(stderr):
    # libpq can wrap both authentication and TLS errors in 'connection ... failed'.
    message = (stderr or b'').lower()
    for code, markers in (
        ('DB_AUTH_FAILED', (b'password authentication failed', b'authentication failed for user',
                            b'no password supplied', b'sasl authentication failed')),
        ('TLS_VERIFY_FAILED', (b'certificate verify failed', b'certificate verification failed',
                               b'does not match host name', b'root certificate file',
                               b'could not read root certificate')),
        ('DB_PERMISSION_DENIED', (b'permission denied for', b'insufficient privilege', b'must be owner of')),
        ('DB_CONNECTION_FAILED', (b'could not translate host name', b'connection refused',
                                  b'timeout expired', b'connection timed out', b'network is unreachable',
                                  b'no route to host', b'server closed the connection unexpectedly',
                                  b'connection reset by peer', b'could not connect to server')),
    ):
        if any(marker in message for marker in markers):
            return code
    return 'PG_DUMP_FAILED'


def export():
    if (os.environ.get('GITHUB_ACTIONS') != 'true' or os.environ.get('GITHUB_REF') != 'refs/heads/main'
            or os.environ.get('GITHUB_EVENT_NAME') != 'workflow_dispatch'):
        raise ValueError('Manual main run only')
    with preflight('DB_URL_FORMAT'):
        password = credentials(os.environ.pop('DB_URL'))
    root = Path(os.environ['RUNNER_TEMP'])
    out = root / 'database.cms'
    if out.exists():
        raise FileExistsError()
    with tempfile.TemporaryDirectory(dir=root) as tmp:
        folder = Path(tmp)
        cert, ca, archive = folder / 'recipient.pem', folder / 'ca.crt', folder / 'database.dump'
        with preflight('RECIPIENT_PEM'):
            der = ssl.PEM_cert_to_DER_cert(os.environ['RECIPIENT'].strip())
        cert.write_text(ssl.DER_cert_to_PEM_cert(der), encoding='ascii')
        with preflight('RECIPIENT_X509'):
            sp.run(['openssl', 'x509', '-in', cert, '-checkend', '0', '-noout'], check=True, capture_output=True)
        with preflight('RECIPIENT_FINGERPRINT'):
            if hashlib.sha256(der).hexdigest() != os.environ['FINGERPRINT'].lower():
                raise ValueError('Recipient mismatch')
        with preflight('CA_BASE64'):
            ca.write_bytes(base64.b64decode(os.environ['CA_BASE64'], validate=True))
        with preflight('CA_CHECKSUM'):
            if digest(ca) != CA_HASH:
                raise ValueError('CA mismatch')
        env = dict(PATH=os.environ['PATH'], PGSSLMODE='verify-full', PGSSLROOTCERT=str(ca),
                   PGCONNECT_TIMEOUT='15', PGOPTIONS='-c default_transaction_read_only=on',
                   PGPASSWORD=password, PGAPPNAME='antemundane-backup')
        pg = Path('/usr/lib/postgresql/18/bin')
        print('TLS read-only dump', flush=True)
        try:
            result = sp.run([pg / 'pg_dump', *db.connection(HOST)[:-1], '-w', '--format=custom',
                             '--lock-wait-timeout=15s', '--file', archive], env=env, capture_output=True, check=True)
        except (sp.CalledProcessError, OSError) as exc:
            code = dump_failure(exc.stderr) if isinstance(exc, sp.CalledProcessError) else 'PG_DUMP_FAILED'
            print('Backup check failed: ' + code, flush=True)
            raise
        if result.stderr:
            print('Backup check failed: PG_DUMP_WARNING', flush=True)
            raise ValueError('Dump warnings')
        print('Checking all archive blocks and encrypting', flush=True)
        seal(pg / 'pg_restore', archive, cert, out)
    print('Encrypted file SHA256:', digest(out))


def decrypt(source, key, expected, restore):
    if digest(source) != expected.lower():
        raise ValueError('Ciphertext SHA256 mismatch')
    stamp = datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%S%fZ')
    directory = db.ROOT / (stamp + '.partial')
    directory.mkdir(mode=0o700)
    archive = directory / db.FILES[0]
    sp.run(['openssl', 'cms', '-decrypt', '-binary', '-inform', 'DER', '-in', source,
            '-inkey', key, '-out', archive], check=True)
    final = db.finalize(restore, directory, stamp)
    db.verify(restore, final)
    return final


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    sub = parser.add_subparsers(dest='action', required=True)
    sub.add_parser('export')
    local = sub.add_parser('decrypt')
    local.add_argument('source', type=Path)
    local.add_argument('key', type=Path)
    local.add_argument('sha256')
    local.add_argument('--bin', type=Path, required=True)
    args = parser.parse_args()
    if args.action == 'export':
        try:
            export()
        except Exception:
            print('Backup stopped; details suppressed')
            sys.exit(1)
    else:
        if sys.version_info < (3, 14) or not db.ROOT.is_absolute() or db.ROOT.resolve().is_relative_to(db.REPO):
            sys.exit('Requires Windows Python 3.14+ and external backup directory')
        print(decrypt(args.source, args.key, args.sha256, db.clients(args.bin)[1]))
        print('Archive verified; restore NOT tested')
