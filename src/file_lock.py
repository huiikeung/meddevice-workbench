"""Hold a non-blocking exclusive lock until the file is closed."""

import errno
import os

if os.name == "nt":
    import msvcrt

    def lock_exclusive(file):
        file.seek(0)
        try:
            msvcrt.locking(file.fileno(), msvcrt.LK_NBLCK, 1)
        except OSError as exc:
            if exc.errno != errno.EACCES:
                raise
            raise BlockingIOError("File is already locked") from exc
else:
    import fcntl

    def lock_exclusive(file):
        fcntl.flock(file, fcntl.LOCK_EX | fcntl.LOCK_NB)
