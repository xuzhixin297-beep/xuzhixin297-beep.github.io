"""Windows / Python 3.14+: only `export` can open a database connection."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess as sp
import sys
from datetime import datetime, timezone

PROJECT = 'semhucbyrqvtljmqfyxd'
ROOT = Path(r'E:\Antemundane-Backups')
REPO = Path(__file__).resolve().parents[1]
TABLES = {'auth.users', 'auth.identities'} | {'public.' + t for t in (
    'profiles friendships journal_submissions page_feedback math_projects physics_projects '
    'forum_posts forum_comments forum_likes forum_hearts forum_reports '
    'dm_messages dm_reads dm_visibility dm_leases').split()}
FILES = ('database.dump', 'schema.sql')


def connection(host):
    if host == f'db.{PROJECT}.supabase.co':
        user = 'postgres'
    elif re.fullmatch(r'aws-\d+-[a-z0-9-]+\.pooler\.supabase\.com', host):
        user = 'postgres.' + PROJECT
    else:
        raise ValueError('仅接受本项目直连主机或 Supabase Session pooler 主机名')
    return ['-h', host, '-p', '5432', '-U', user, '-d', 'postgres', '-W']


def run(exe, *args, capture=False):
    env = {k: v for k, v in os.environ.items() if not k.upper().startswith('PG')}
    env.update(PGSSLMODE='verify-full', PGSSLROOTCERT=str(ROOT / 'prod-ca-2021.crt'), PGCONNECT_TIMEOUT='15',
               PGOPTIONS='-c default_transaction_read_only=on')
    return sp.run([exe, *args], env=env, check=True,
                  stdout=sp.PIPE if capture else None).stdout


def clients(folder):
    dump = folder / 'pg_dump.exe' if folder else shutil.which('pg_dump.exe')
    if not dump or not Path(dump).is_file():
        raise ValueError('未找到 pg_dump.exe，请用 --bin 指定客户端目录')
    dump = Path(dump).resolve()
    restore = dump.with_name('pg_restore.exe')
    versions = [run(p, '--version', capture=True).decode().strip() for p in (dump, restore)]
    print(*versions, sep='\n')
    numbers = [re.search(r'\b(\d+)\.\d+', v) for v in versions]
    if not all(numbers) or numbers[0][0] != numbers[1][0] or int(numbers[0][1]) < 17:
        raise ValueError('请使用同一版本的 PostgreSQL 17 或更新客户端')
    return dump, restore


def inspect_archive(restore, archive):
    toc = run(restore, '--list', archive, capture=True).decode('utf8', 'replace')
    found = {s + '.' + t for s, t in re.findall(
        r'(?m)^\d+; +\d+ +\d+ TABLE DATA (\w+) (\w+) ', toc)}
    missing = TABLES - found
    if missing:
        raise ValueError('缺少数据条目：' + ', '.join(sorted(missing)))
    # Generate SQL into the null device, never execute it.
    run(restore, '--exit-on-error', '--file', os.devnull, archive)
    return sorted(found)


def hashes(directory):
    result = {}
    for name in FILES:
        path = directory / name
        if not path.stat().st_size:
            raise ValueError('空文件：' + name)
        with path.open('rb') as stream:
            result[name] = hashlib.file_digest(stream, 'sha256').hexdigest()
    return result


def export(dump, restore, host):
    args = connection(host)
    if ROOT.resolve().is_relative_to(REPO) or not ROOT.is_absolute():
        raise ValueError('必须使用仓库外的绝对路径')
    stamp = datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%S%fZ')
    directory = ROOT / (stamp + '.partial')
    directory.mkdir(mode=0o700, parents=True)
    run(dump, *args, '--format=custom', '--lock-wait-timeout=15s', '--file', directory / FILES[0])
    return finalize(restore, directory, stamp)


def finalize(restore, directory, stamp):
    archive = directory / FILES[0]
    tables = inspect_archive(restore, archive)
    run(restore, '--schema-only', '--file', directory / FILES[1], archive)
    report = dict(project=PROJECT, utc=stamp, sha256=hashes(directory), tables=tables,
                  check='archive read; required entries present; restore NOT tested')
    (directory / 'manifest.json').write_text(json.dumps(report, indent=2), encoding='utf8')
    return directory.rename(directory.parent / stamp)


def verify(restore, directory):
    if directory.name.endswith('.partial'):
        raise ValueError('未完成的备份')
    report = json.loads((directory / 'manifest.json').read_text(encoding='utf8'))
    if report['project'] != PROJECT or report['sha256'] != hashes(directory):
        raise ValueError('项目或文件校验不符')
    if report['tables'] != inspect_archive(restore, directory / FILES[0]):
        raise ValueError('归档目录不符')


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--bin', type=Path)
    commands = parser.add_subparsers(dest='action', required=True)
    commands.add_parser('check')
    commands.add_parser('export').add_argument('host')
    commands.add_parser('verify').add_argument('directory', type=Path)
    options = parser.parse_args()
    try:
        dump, restore = clients(options.bin)
        if options.action == 'export':
            if sys.version_info < (3, 14) or not sys.stdin.isatty():
                raise ValueError('需要 Python 3.14+ 和本地交互终端')
            if input(f'确认导出 {PROJECT} 到 {ROOT}，输入 EXPORT：') != 'EXPORT':
                sys.exit('已取消')
            directory = export(dump, restore, options.host)
            print(directory)
            verify(restore, directory)
            print('归档复检通过；未实际恢复')
        elif options.action == 'verify':
            verify(restore, options.directory)
            print('校验通过；未实际恢复')
    except (OSError, ValueError, KeyError, sp.CalledProcessError) as error:
        sys.exit(f'停止：{error}')
