"""Register all background scheduler jobs."""

from __future__ import annotations

from apscheduler.schedulers.background import BackgroundScheduler


def register_jobs(app, scheduler: BackgroundScheduler) -> list[str]:
    from scheduler_jobs import (
        build_rankings,
        closure_materialization,
        condicaster,
        delete_orphan_storage_objects,
        delete_unattached_files,
        notification_digests,
        purge_unactivated_accounts,
        topo_quality_week,
    )

    return [
        build_rankings.register(app, scheduler),
        condicaster.register(app, scheduler),
        notification_digests.register(app, scheduler),
        closure_materialization.register(app, scheduler),
        delete_unattached_files.register(app, scheduler),
        topo_quality_week.register(app, scheduler),
        purge_unactivated_accounts.register(app, scheduler),
        delete_orphan_storage_objects.register(app, scheduler),
    ]
