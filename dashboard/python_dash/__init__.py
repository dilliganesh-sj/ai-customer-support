"""Helper for FastAPI: expose the Python dashboard router and helpers.

Importing this module does NOT connect to the database; it only builds the
router, so ``app.main`` can ``include_router(dashboard.python_dash.main.router)``
safely whether or not Postgres is reachable.
"""

from .main import router, public, require_login, TEMPLATE_DIR

__all__ = ["router", "public", "require_login", "TEMPLATE_DIR"]