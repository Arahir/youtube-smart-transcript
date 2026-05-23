from fastapi.testclient import TestClient

from app.main import app


def test_delete_folder_endpoint(monkeypatch, tmp_path) -> None:
    monkeypatch.chdir(tmp_path)

    with TestClient(app) as client:
        created = client.post("/api/folders", json={"name": "Delete me"})
        assert created.status_code == 200
        folder_id = created.json()["id"]

        deleted = client.delete(f"/api/folders/{folder_id}")
        assert deleted.status_code == 200
        assert deleted.json() == {"status": "deleted"}
        assert client.get("/api/folders").json() == []
