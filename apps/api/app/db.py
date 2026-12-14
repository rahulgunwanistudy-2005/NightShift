import asyncio
import os
import re
import sqlite3
from contextlib import asynccontextmanager
from pathlib import Path

MIGRATION = Path(__file__).resolve().parents[1] / 'migrations' / '001_initial.sql'


class Connection:
    def __init__(self, driver, postgres):
        self.driver = driver
        self.postgres = postgres

    def _sqlite(self, sql, args):
        indices = [int(number) - 1 for number in re.findall(r'\$(\d+)', sql)]
        return re.sub(r'\$\d+', '?', sql), tuple(args[index] for index in indices)

    async def execute(self, sql, *args):
        if self.postgres:
            return await self.driver.execute(sql, *args)
        return self.driver.execute(*self._sqlite(sql, args))

    async def fetch(self, sql, *args):
        if self.postgres:
            return [dict(row) for row in await self.driver.fetch(sql, *args)]
        return [dict(row) for row in self.driver.execute(*self._sqlite(sql, args)).fetchall()]

    async def one(self, sql, *args):
        rows = await self.fetch(sql, *args)
        return rows[0] if rows else None


class Database:
    def __init__(self, url=None):
        self.url = url if url is not None else os.getenv('DATABASE_URL', 'sqlite:///nightshift.sqlite3')
        self.pool = None
        self.sqlite = None
        self.lock = asyncio.Lock()
        self.postgres = self.url.startswith(('postgresql://', 'postgres://'))

    async def start(self):
        if self.postgres:
            import asyncpg
            self.pool = await asyncpg.create_pool(self.url, min_size=1, max_size=4, command_timeout=10, statement_cache_size=0)
            async with self.pool.acquire() as connection, connection.transaction():
                await connection.execute('SELECT pg_advisory_xact_lock(674301)')
                await connection.execute(MIGRATION.read_text())
        else:
            if not self.url.startswith('sqlite:///'):
                raise ValueError('Expected a PostgreSQL or SQLite database URL.')
            self.sqlite = sqlite3.connect(self.url.removeprefix('sqlite:///'), isolation_level=None)
            self.sqlite.row_factory = sqlite3.Row
            self.sqlite.execute('PRAGMA foreign_keys = ON')
            self.sqlite.execute('PRAGMA journal_mode = WAL')
            self.sqlite.executescript(MIGRATION.read_text())

    async def close(self):
        if self.pool:
            await self.pool.close()
        if self.sqlite:
            self.sqlite.close()

    @asynccontextmanager
    async def transaction(self):
        if self.postgres:
            async with self.pool.acquire() as driver, driver.transaction():
                # Serialize state transitions across deployments that briefly overlap.
                await driver.execute('SELECT pg_advisory_xact_lock(674302)')
                yield Connection(driver, True)
        else:
            async with self.lock:
                self.sqlite.execute('BEGIN IMMEDIATE')
                try:
                    yield Connection(self.sqlite, False)
                except BaseException:
                    self.sqlite.rollback()
                    raise
                else:
                    self.sqlite.commit()
