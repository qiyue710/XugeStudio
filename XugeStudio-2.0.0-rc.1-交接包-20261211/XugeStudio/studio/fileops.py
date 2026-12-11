"""Portable process locks and no-overwrite publication on a single filesystem."""
import contextlib
import os
import time
from pathlib import Path

@contextlib.contextmanager
def file_lock(path,cancel=lambda:False,wait=True):
    path=Path(path);path.parent.mkdir(parents=True,exist_ok=True)
    with path.open("a+b") as handle:
        if os.name=="nt":
            import msvcrt
            if path.stat().st_size==0:handle.write(b"\0");handle.flush()
        else:import fcntl
        while True:
            if cancel():raise InterruptedError("操作已取消")
            try:
                if os.name=="nt":
                    handle.seek(0);msvcrt.locking(handle.fileno(),msvcrt.LK_NBLCK,1)
                else:fcntl.flock(handle,fcntl.LOCK_EX|fcntl.LOCK_NB)
                break
            except OSError as ex:
                import errno
                if ex.errno not in (errno.EACCES,errno.EAGAIN,errno.EDEADLK):raise
                if not wait:raise BlockingIOError("任务仍在进行") from ex
                time.sleep(.08)
        try:yield
        finally:
            if os.name=="nt":
                handle.seek(0);msvcrt.locking(handle.fileno(),msvcrt.LK_UNLCK,1)
            else:fcntl.flock(handle,fcntl.LOCK_UN)

def rename_new(source,dest):
    """Atomically reserve a public name on the supported systems."""
    import ctypes
    import sys
    if os.name=='nt':return os.rename(source,dest)
    if sys.platform.startswith('linux'):
        libc=ctypes.CDLL(None,use_errno=True)
        rename=getattr(libc,'renameat2',None)
        if rename is not None:
            if rename(-100,os.fsencode(source),-100,os.fsencode(dest),1)==0:return
            number=ctypes.get_errno()
            raise OSError(number,os.strerror(number),str(dest))
    raise OSError('此文件系统无法保证无覆盖发布，请选择其他目标位置')

def publish_file(source,dest):
    """Caller holds the target lock. Never stream partial bytes to a public name."""
    source,dest=Path(source),Path(dest)
    if dest.exists():raise FileExistsError("已存在文件："+dest.name)
    if os.name=="nt":os.rename(source,dest);return
    try:os.link(source,dest)
    except FileExistsError:raise
    except OSError as exc:
        import errno
        if exc.errno not in (errno.EOPNOTSUPP,errno.ENOTSUP,errno.EPERM):raise
        rename_new(source,dest)

def check_cancel(cancel):
    if cancel():raise InterruptedError("操作已取消")

@contextlib.contextmanager
def work_area(parent,prefix,cancel=lambda:False):
    """Reclaim only our marked, unlocked staging directories, never another active task."""
    import shutil
    import uuid
    from contextlib import ExitStack
    parent=Path(parent);parent.mkdir(parents=True,exist_ok=True);locks=parent/'.xuge-tasks'
    guard=locks/(prefix+'guard.lock')
    with ExitStack() as held:
        with file_lock(guard,cancel):
            for old in parent.glob(prefix+'*'):
                ident=old.name[len(prefix):]
                if len(ident)!=32 or not all(c in '0123456789abcdef' for c in ident) or old.is_symlink() or not old.is_dir():continue
                lock=locks/(ident+'.lock');marker=old/'.xuge-owner'
                if not lock.is_file() or not marker.is_file() or marker.read_bytes()!=b'xuge-stage-v1':continue
                try:
                    with file_lock(lock,wait=False):shutil.rmtree(old)
                except (BlockingIOError,PermissionError):continue
                lock.unlink(missing_ok=True)
            ident=uuid.uuid4().hex;stage=parent/(prefix+ident);lease=locks/(ident+'.lock')
            held.enter_context(file_lock(lease,cancel))
            stage.mkdir()
            try:(stage/'.xuge-owner').write_bytes(b'xuge-stage-v1')
            except BaseException:
                shutil.rmtree(stage,ignore_errors=True);held.close();lease.unlink(missing_ok=True);raise
        try:yield stage
        finally:
            with file_lock(guard):
                shutil.rmtree(stage,ignore_errors=True);held.close()
                if not stage.exists():lease.unlink(missing_ok=True)
