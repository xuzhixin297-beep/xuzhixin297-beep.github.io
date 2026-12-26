"""Offline Windows drill with a disposable PostgreSQL cluster, never a remote URI."""
from contextlib import redirect_stderr, redirect_stdout
from io import StringIO
import os
import sys
from pathlib import Path
import secrets
import socket
import subprocess as sp
import tempfile
import unittest
from unittest.mock import patch
import yaml
import cloud_backup as c


class Drill(unittest.TestCase):
    def test_policy(self):
        w = yaml.safe_load((c.db.REPO / '.github/workflows/supabase-backup.yml').read_text())
        self.assertEqual(list(w['on']), ['workflow_dispatch'])
        self.assertEqual(w['permissions'], {'contents': 'read'})
        job = w['jobs']['backup']
        self.assertIn('refs/heads/main', job['if'])
        self.assertEqual(job['environment'], 'production-backup')
        steps = job['steps']
        self.assertEqual([s for s in steps if 'upload-artifact' in s.get('uses', '')], [steps[-1]])
        self.assertEqual(steps[-1]['if'], 'success()')
        self.assertEqual(steps[-1]['with']['path'], '${{ runner.temp }}/database.cms')
        self.assertEqual(steps[-1]['with']['retention-days'], 1)
        self.assertEqual(steps[-2]['env']['BACKUP_PASSWORD'], '${{ secrets.SUPABASE_BACKUP_PASSWORD }}')
        self.assertNotIn('SUPABASE_DB_URL', str(w))
        self.assertEqual(c.db.connection(c.HOST)[:-1], [
            '-h', 'aws-0-ap-northeast-1.pooler.supabase.com', '-p', '5432',
            '-U', 'postgres.' + c.db.PROJECT, '-d', 'postgres'])

    def test_no_url_fallback(self):
        with patch.dict(os.environ, dict(GITHUB_ACTIONS='true', GITHUB_REF='refs/heads/main',
                        GITHUB_EVENT_NAME='workflow_dispatch', DB_URL='private-marker'), clear=True), \
                patch.object(sp, 'run') as run, redirect_stdout(StringIO()) as log, self.assertRaises(KeyError):
            c.export()
        run.assert_not_called()
        self.assertEqual(log.getvalue(), 'Backup check failed: BACKUP_PASSWORD_MISSING\n')

    def test_roundtrip(self):
        pg = Path(os.environ['LOCALAPPDATA']) / 'Antemundane-PG18/pgsql/bin'
        root = Path(self.enterContext(tempfile.TemporaryDirectory(dir=c.db.ROOT)))
        self.ca = c.db.ROOT / 'prod-ca-2021.crt'
        self.enterContext(patch.object(c.db, 'ROOT', root))
        cert, key = root / 'test.crt', root / 'test.key'
        sp.run(['openssl', 'req', '-new', '-x509', '-newkey', 'rsa:3072', '-nodes', '-days', '1',
                '-subj', '/CN=TEST', '-keyout', key, '-out', cert], check=True, stderr=sp.PIPE)
        with socket.socket() as sock:
            sock.bind(('127.0.0.1', 0))
            port = str(sock.getsockname()[1])
        env = {k: v for k, v in os.environ.items() if not k.upper().startswith('PG')}
        env.update(PGHOST='127.0.0.1', PGPORT=port, PGUSER='fixture', PGPASSWORD=secrets.token_hex(24))
        def run(tool, *args):
            # On Windows the server inherits pg_ctl's handles; never pipe its stdout.
            return sp.run([pg / (tool + '.exe'), *args], env=env, check=True,
                          stdout=sp.PIPE if tool == 'psql' else sp.DEVNULL).stdout
        pw = root / 'testpw'
        pw.write_text(env['PGPASSWORD'] + '\n')
        data = root / 'data'
        run('initdb', '-D', data, '-U', 'fixture', '-A', 'scram-sha-256', '--pwfile', pw, '--locale=C', '-E', 'UTF8')
        run('pg_ctl', '-D', data, '-l', root / 'log', '-o', f'-h 127.0.0.1 -p {port}', '-w', 'start')
        self.addCleanup(run, 'pg_ctl', '-D', data, '-m', 'fast', '-w', 'stop')
        sql = 'CREATE SCHEMA auth;' + ''.join(f'CREATE TABLE {t} (id int);' for t in c.db.TABLES | c.LIBRARY)
        run('psql', '-X', '-d', 'postgres', '-c', sql + 'INSERT INTO public.library_analyses VALUES (42);')
        archive, out = root / 'fixture.dump', root / 'database.cms'
        restore = pg / 'pg_restore.exe'
        run('pg_dump', '-Fc', '-f', archive, 'postgres')
        with self.assertRaises(sp.CalledProcessError):
            c.seal(restore, archive, pw, out)
        self.assertFalse(out.exists())
        # Simulate the hosted runner; never forward the production host to any program.
        real = sp.run
        def fixture(cmd, **kw):
            self.assertNotIn('BACKUP_PASSWORD', os.environ)
            if Path(cmd[0]).name == 'pg_dump':
                self.assertEqual(kw['env']['PGPASSWORD'], 'dummy%42@#:/?+!$')
                self.assertEqual(kw['env']['PGSSLMODE'], 'verify-full')
                self.assertNotIn('dummy', str(cmd))
                Path(cmd[-1]).write_bytes(archive.read_bytes())
                return sp.CompletedProcess(cmd, 0, stderr=b'')
            self.assertNotIn('PGPASSWORD', kw.get('env', os.environ))
            if Path(cmd[0]).name == 'pg_restore':
                cmd = [restore, *cmd[1:]]
            return real(cmd, **kw)
        pem = cert.read_text()
        settings = dict(GITHUB_ACTIONS='true', GITHUB_REF='refs/heads/main', RUNNER_TEMP=str(root),
                        GITHUB_EVENT_NAME='workflow_dispatch', RECIPIENT=pem,
                        FINGERPRINT=c.hashlib.sha256(c.ssl.PEM_cert_to_DER_cert(pem)).hexdigest(),
                        BACKUP_PASSWORD='dummy%42@#:/?+!$',
                        CA_BASE64=c.base64.b64encode((self.ca).read_bytes()).decode())
        for field, bad, stage in [
            ('BACKUP_PASSWORD', '', 'BACKUP_PASSWORD_MISSING'),
            ('RECIPIENT', 'private-marker', 'RECIPIENT_PEM'),
            ('RECIPIENT', c.ssl.DER_cert_to_PEM_cert(b'bad'), 'RECIPIENT_X509'),
            ('FINGERPRINT', '0' * 64, 'RECIPIENT_FINGERPRINT'),
            ('CA_BASE64', 'private-marker!', 'CA_BASE64'),
            ('CA_BASE64', 'YWJj', 'CA_CHECKSUM'),
        ]:
            with self.subTest(stage=stage):
                result = sp.run([sys.executable, '-B', c.__file__, 'export'],
                                env={**env, **settings, field: bad}, capture_output=True, text=True)
                self.assertEqual(result.returncode, 1)
                self.assertEqual(result.stdout, f'Backup check failed: {stage}\nBackup stopped; details suppressed\n')
                self.assertEqual(result.stderr, '')
                self.assertFalse(out.exists())
        for code, message in [
            ('DB_AUTH_FAILED', b'connection to server failed: FATAL: password authentication failed for user'),
            ('TLS_VERIFY_FAILED', b'connection to server failed: SSL error: certificate verify failed'),
            ('TLS_VERIFY_FAILED', b'server certificate for private-marker does not match host name'),
            ('DB_CONNECTION_FAILED', b'could not translate host name'),
            ('DB_CONNECTION_FAILED', b'connection to server failed: timeout expired'),
            ('DB_PERMISSION_DENIED', b'ERROR: permission denied for table private-marker'),
            ('PG_DUMP_FAILED', b'unknown error \xff'),
            ('PG_DUMP_FAILED', b''),
            ('PG_DUMP_FAILED', None),
            ('PG_DUMP_WARNING', b'warning: permission denied for schema'),
        ]:
            with self.subTest(code=code, message=message):
                def fail_dump(cmd, **kw):
                    if Path(cmd[0]).name != 'pg_dump':
                        return fixture(cmd, **kw)
                    self.assertTrue(kw['capture_output'] and kw['check'])
                    self.assertEqual(kw['env']['PGOPTIONS'], '-c default_transaction_read_only=on')
                    if message is None:
                        raise FileNotFoundError('private-marker')
                    raw = message + b'\n::error::postgres://private-marker@host' if message else b''
                    if code == 'PG_DUMP_WARNING':
                        return sp.CompletedProcess(cmd, 0, stderr=raw)
                    raise sp.CalledProcessError(1, cmd, output=b'private-marker', stderr=raw)

                stdout, stderr = StringIO(), StringIO()
                with patch.dict(os.environ, settings), patch.object(sp, 'run', fail_dump), \
                        redirect_stdout(stdout), redirect_stderr(stderr), \
                        self.assertRaises((sp.CalledProcessError, FileNotFoundError, ValueError)):
                    c.export()
                self.assertEqual(stdout.getvalue(), f'TLS read-only dump\nBackup check failed: {code}\n')
                self.assertEqual(stderr.getvalue(), '')
                self.assertFalse(out.exists())
        with patch.object(sp, 'run', fixture):
            with patch.dict(os.environ, {**settings, 'FINGERPRINT': '0'*64}), self.assertRaises(ValueError):
                c.export()
            self.assertFalse(out.exists())
            with patch.dict(os.environ, settings):
                c.export()
        checksum = c.digest(out)
        final = c.decrypt(out, key, checksum, restore)
        self.assertEqual(c.digest(final / 'database.dump'), c.digest(archive))
        run('createdb', 'drill')
        run('pg_restore', '-e', '-d', 'drill', final / 'database.dump')
        self.assertEqual(run('psql', '-XAt', '-d', 'drill', '-c', 'SELECT id FROM public.library_analyses').strip(), b'42')
        damaged = bytearray(out.read_bytes())
        damaged[-1] ^= 1
        out.write_bytes(damaged)
        with self.assertRaises(ValueError):
            c.decrypt(out, key, checksum, restore)
        with self.assertRaises(sp.CalledProcessError):
            c.decrypt(out, key, c.digest(out), restore)
        self.assertEqual(list(root.glob('*/manifest.json')), [final / 'manifest.json'])
        archive.write_bytes(archive.read_bytes()[:100])
        with self.assertRaises(sp.CalledProcessError):
            c.seal(restore, archive, cert, root / 'bad.cms')
        self.assertFalse((root / 'bad.cms').exists())


if __name__ == '__main__':
    unittest.main()
