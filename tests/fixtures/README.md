# fixtures/

Sample files used by tests.

    fixtures/
    └── snapshots/    reference PNGs for renderer snapshot tests (created on first run)

Snapshots are generated, not written by hand. Review each new image before you
commit it, and regenerate them only after an intentional visual change:

    pytest tests/core/test_renderer.py --update-snapshots
Running the suite
From the project root:
