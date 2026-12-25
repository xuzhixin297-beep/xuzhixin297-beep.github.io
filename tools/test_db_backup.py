import unittest
from unittest.mock import patch
from pathlib import Path
from tempfile import TemporaryDirectory
import db_backup as db


class Backup(unittest.TestCase):
    host = f'db.{db.PROJECT}.supabase.co'

    def setUp(self):
        temp = TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.tables = db.TABLES.copy()
        self.enterContext(patch.object(db, 'ROOT', self.root))
        self.enterContext(patch.object(db, 'run', self.fake))

    def fake(self, exe, *args, capture=False):
        if capture:
            return ''.join(f'10; 0 42 TABLE DATA {t.replace(".", " ")} postgres\n'
                           for t in self.tables).encode()
        if exe == 'dump':
            self.assertIn('-W', args)
            args[-1].write_bytes(b'fixture')
        else:
            self.assertNotIn('-d', args)
            if '--schema-only' in args:
                args[-2].write_bytes(b'schema')
            else:
                self.assertEqual(args[-2], db.os.devnull)

    def test_round_trip(self):
        directory = db.export('dump', 'restore', self.host)
        db.verify('restore', directory)
        for name in db.FILES:
            path = directory / name
            saved = path.read_bytes()
            path.write_bytes(b'changed')
            with self.assertRaises(ValueError):
                db.verify('restore', directory)
            path.write_bytes(saved)

    def test_missing(self):
        self.tables.remove('auth.users')
        with self.assertRaisesRegex(ValueError, 'auth.users'):
            db.export('dump', 'restore', self.host)
        self.assertEqual([p.suffix for p in self.root.iterdir()], ['.partial'])

    def test_host(self):
        self.assertIn('postgres.' + db.PROJECT, db.connection('aws-0-us-east-1.pooler.supabase.com'))
        for bad in ['localhost', self.host + '.example.org', 'postgres://example', self.host + ':6543']:
            with self.assertRaises(ValueError):
                db.connection(bad)

    def test_repo(self):
        with patch.object(db, 'ROOT', db.REPO / 'public'), self.assertRaises(ValueError):
            db.export('dump', 'restore', self.host)


if __name__ == '__main__':
    unittest.main()
