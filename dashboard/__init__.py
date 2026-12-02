"""Marks the dashboard directory as a Python package.

This lets FastAPI import ``dashboard.python_dash`` so the server-rendered
version can be served next to (or instead of) the React build. It is inert
for the Node/TypeScript tooling in this directory.
"""