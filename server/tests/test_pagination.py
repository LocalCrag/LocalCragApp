import pytest

from extensions import db
from models.line import Line
from util.pagination import MAX_PER_PAGE


@pytest.fixture
def requested_page_sizes(monkeypatch):
    sizes = []
    paginate = db.paginate

    def recording_paginate(*args, **kwargs):
        sizes.append(kwargs.get("per_page"))
        return paginate(*args, **kwargs)

    monkeypatch.setattr(db, "paginate", recording_paginate)
    return sizes


def _list_urls():
    line_id = Line.get_id_by_slug("the-vessel")
    return [
        "/api/lines?page=1&per_page={size}",
        "/api/ascents?page=1&per_page={size}",
        "/api/history?page=1&per_page={size}",
        "/api/gallery?page=1&per_page={size}",
        f"/api/comments?object-type=Line&object-id={line_id}&page=1&per-page={{size}}",
    ]


def test_list_endpoints_cap_the_page_size(client, requested_page_sizes):
    for url in _list_urls():
        requested_page_sizes.clear()
        rv = client.get(url.format(size=10_000_000))
        assert rv.status_code == 200, (url, rv.text)
        assert requested_page_sizes == [MAX_PER_PAGE], url


def test_todo_list_caps_the_page_size(client, user_token, requested_page_sizes):
    rv = client.get("/api/todos?page=1&per_page=10000000", token=user_token)
    assert rv.status_code == 200, rv.text
    assert requested_page_sizes == [MAX_PER_PAGE]


@pytest.mark.parametrize("query", ["page=abc", "page=0", "page=-1", "per_page=abc", "per_page=0"])
def test_list_endpoints_reject_malformed_paging(client, query):
    for url in ("/api/lines?", "/api/ascents?", "/api/history?", "/api/gallery?"):
        rv = client.get(url + query)
        assert rv.status_code == 400, (url + query, rv.text)
