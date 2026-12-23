from flask import current_app


def _preflight(client, origin):
    return client.options(
        "/api/lines",
        headers={
            "Origin": origin,
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "Content-Type, X-CSRF-Token",
        },
    )


def test_cors_preflight_allows_frontend_origin(client):
    origin = current_app.config["FRONTEND_HOST"]
    response = _preflight(client, origin)

    assert response.headers.get("Access-Control-Allow-Origin") == origin
    assert response.headers.get("Access-Control-Allow-Credentials") == "true"
    assert "POST" in response.headers.get("Access-Control-Allow-Methods", "")


def test_cors_preflight_rejects_other_origin(client):
    response = _preflight(client, "https://evil.example.com")

    assert "Access-Control-Allow-Origin" not in response.headers
    assert "Access-Control-Allow-Credentials" not in response.headers


def test_cors_simple_request_exposes_headers_only_to_frontend_origin(client):
    origin = current_app.config["FRONTEND_HOST"]
    response = client.get("/api/health", headers={"Origin": origin})
    assert response.headers.get("Access-Control-Allow-Origin") == origin
    assert "X-Topo-Points-Delta" in response.headers.get("Access-Control-Expose-Headers", "")

    response = client.get("/api/health", headers={"Origin": "https://evil.example.com"})
    assert "Access-Control-Allow-Origin" not in response.headers
