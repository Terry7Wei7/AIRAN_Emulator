#!/usr/bin/env python3
"""Keep newest PM XML by measurement end time, not upload arrival time.
Run on the receiving server. Does not recurse or touch .part/scripts/config.
"""
import argparse
from datetime import datetime, timedelta
import fcntl
import os
from pathlib import Path
import re
import stat
import time

PEGATRON = re.compile(r'^A(?P<date>\d{8})\.(?P<start>\d{4}(?:\d{2})?)(?P<start_zone>[+-]\d{4})-(?P<end>\d{4}(?:\d{2})?)(?P<end_zone>[+-]\d{4})_\d+-(?:cu|du\d*)\.xml$')
LEGACY = re.compile(r'^pm-gnb-\d+-.+-(\d{9,12})-(\d{9,12})-[0-9a-fA-F]{8}\.xml$')


def measurement_end(name):
    match = PEGATRON.fullmatch(name)
    if match:
        parts = match.groupdict()
        def parse(clock, zone):
            pattern = '%Y%m%d%H%M%S%z' if len(clock) == 6 else '%Y%m%d%H%M%z'
            return datetime.strptime(parts['date'] + clock + zone, pattern)
        try:
            start = parse(parts['start'], parts['start_zone'])
            end = parse(parts['end'], parts['end_zone'])
            if end < start:
                end += timedelta(days=1)
            return end.timestamp()
        except ValueError:
            return None
    match = LEGACY.fullmatch(name)
    if match:
        start, end = map(int, match.groups())
        return end if start <= end else None
    return None


def identity(info):
    return info.st_dev, info.st_ino, info.st_mtime_ns, info.st_size


def cleanup(directory, keep=20, dry_run=False):
    if keep < 1:
        raise ValueError('keep must be at least 1')
    directory = Path(directory).resolve(strict=True)
    fd = os.open(directory, os.O_RDONLY | os.O_DIRECTORY)
    lock = None
    try:
        if not dry_run:
            lock = os.open('.pm-cleanup.lock', os.O_CREAT | os.O_RDWR | os.O_NOFOLLOW, 0o600, dir_fd=fd)
            try:
                fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
            except BlockingIOError:
                print('已有清理程序執行中，本次略過。', flush=True)
                return None
        candidates = []
        with os.scandir(fd) as entries:
            for entry in entries:
                end = measurement_end(entry.name)
                if end is None:
                    continue
                try:
                    info = entry.stat(follow_symlinks=False)
                except FileNotFoundError:
                    continue
                if stat.S_ISREG(info.st_mode):
                    candidates.append((end, entry.name, identity(info)))
        candidates.sort(key=lambda row: (row[0], row[1]), reverse=True)
        removed = skipped = failed = 0
        for _, name, original in candidates[keep:]:
            try:
                current = os.stat(name, dir_fd=fd, follow_symlinks=False)
                if not stat.S_ISREG(current.st_mode) or identity(current) != original:
                    skipped += 1
                    continue
                if dry_run:
                    print('將刪除：' + name)
                else:
                    os.unlink(name, dir_fd=fd)
                removed += 1
            except FileNotFoundError:
                skipped += 1
            except OSError as error:
                failed += 1
                print(f'刪除失敗：{name} ({error.strerror})', flush=True)
        result = {'found': len(candidates), 'kept': min(keep, len(candidates)),
                  'removed': removed, 'skipped': skipped, 'failed': failed}
        action = '預計刪除' if dry_run else '刪除'
        print(f'{datetime.now():%Y-%m-%d %H:%M:%S} {directory}：找到 {len(candidates)} 個 PM XML，'
              f'保留 {result["kept"]} 個，{action} {removed} 個，略過 {skipped} 個，失敗 {failed} 個。', flush=True)
        return result
    finally:
        if lock is not None:
            os.close(lock)
        os.close(fd)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--directory', default='/home/k200/PMemu', help='PM 接收目錄')
    parser.add_argument('--keep', type=int, default=20, help='全部 gNB／CU／DU 合計保留幾個 XML，預設 20')
    parser.add_argument('--dry-run', action='store_true', help='預覽，不刪除')
    parser.add_argument('--interval', type=int, default=0, help='每隔幾秒執行；預設 0，只執行一次')
    args = parser.parse_args()
    if args.keep < 1 or args.interval < 0:
        parser.error('--keep 至少 1，--interval 不可小於 0')
    try:
        while True:
            result = cleanup(args.directory, args.keep, args.dry_run)
            if result and result['failed']:
                raise SystemExit(1)
            if not args.interval:
                break
            time.sleep(args.interval)
    except KeyboardInterrupt:
        pass
    except (OSError, ValueError) as error:
        parser.exit(1, f'清理失敗：{error}\n')


if __name__ == '__main__':
    main()
