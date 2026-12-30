"""For low-priority jobs on the Room's job line (queued with --low).

Between steps, call should_yield(). When it is True, another job needs your card: save your work, then call leave()
(it exits with code 75). The Room puts the job back in line and starts the same command again when the card is free,
so the job must pick up from what it saved. Exit code 0 always means "finished".

    import sys; sys.path.insert(0, r'<the folder this file is in>'); import room_yield
    for step in range(start, total):
        train_one_step()
        if step % 50 == 0 and room_yield.should_yield():
            save_checkpoint(); room_yield.leave()
"""
import os, sys

def yield_file():
    return os.path.join(os.environ.get('ROOM_JOBS') or os.path.join(os.path.dirname(os.path.abspath(__file__)), 'work', 'jobs'), 'job-%s.yield' % os.environ.get('ROOM_JOB', ''))

def should_yield():
    return bool(os.environ.get('ROOM_JOB')) and os.path.exists(yield_file())

def leave():
    sys.exit(75)
