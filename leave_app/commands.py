import click
from flask import current_app

from .extensions import db
from .services.emailing import process_email_queue
from .services.scheduler import run_email_worker_loop, run_scheduled_daily_summary
from .services.seed import ensure_seed_data


def register_commands(app):
    @app.cli.command("process-email-queue")
    @click.option("--limit", default=None, type=int, help="Maximum queued emails to process in one run.")
    def process_email_queue_command(limit):
        """Send queued email notifications."""
        processed = process_email_queue(limit=limit)
        click.echo(f"Processed {processed} queued email(s).")

    @app.cli.command("run-email-worker")
    def run_email_worker_command():
        """Run the dedicated PostgreSQL-backed email queue worker loop."""
        run_email_worker_loop(current_app._get_current_object(), once=False)

    @app.cli.command("queue-daily-summary")
    def queue_daily_summary_command():
        """Queue daily pending summary emails with distributed PostgreSQL lease protection."""
        ran = run_scheduled_daily_summary()
        if ran:
            click.echo("Queued daily summary emails.")
        else:
            click.echo("Skipped daily summary; another coordinator holds the lease.")

    @app.cli.command("init-sample-data")
    def init_sample_data_command():
        """Create guarded sample users and reference data."""
        message, status_code = ensure_seed_data()
        if status_code >= 400:
            raise click.ClickException(message)
        click.echo(message)
