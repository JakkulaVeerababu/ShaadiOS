"""Event storage with revision-conditional writes.

Keys within one wedding:
  pk = EVENT#<id>, sk = STATE           current state (written only if revision matches)
  pk = EVENT#<id>, sk = PROPOSAL#<id>   immutable candidate linked to a base revision
  pk = EVENT#<id>, sk = MESSAGE#<key>   delivery reservation, no phone numbers or content

Backends: DynamoDB (DynamoDB Local for the demo), a JSON-file store for running
without Docker, and an in-memory store for tests.
"""

from __future__ import annotations

import json
import os
import threading
from pathlib import Path
from urllib.parse import urlparse

MAX_ITEM_BYTES = 380_000  # stay under DynamoDB's 400 KB item limit with headroom
LOCAL_HOSTS = {"localhost", "127.0.0.1", "host.docker.internal", "dynamodb-local", "dynamodb"}


class ConflictError(Exception):
    """The stored revision no longer matches the expected one."""


class ItemTooLarge(Exception):
    pass


def _dump(obj: dict) -> str:
    body = json.dumps(obj, separators=(",", ":"), sort_keys=True)
    if len(body.encode("utf-8")) > MAX_ITEM_BYTES:
        raise ItemTooLarge(f"Serialised item is {len(body)} bytes; limit {MAX_ITEM_BYTES}.")
    return body


class MemoryStore:
    def __init__(self) -> None:
        self._items: dict[tuple[str, str], str] = {}
        self._lock = threading.Lock()

    def get_state(self, event_id: str) -> dict | None:
        raw = self._items.get((f"EVENT#{event_id}", "STATE"))
        return json.loads(raw) if raw else None

    def put_state(self, state: dict, expected_revision: int | None, *, expected_progress: int | None = None) -> None:
        key = (f"EVENT#{state['eventId']}", "STATE")
        body = _dump(state)
        with self._lock:
            current = self._items.get(key)
            if expected_revision is None:
                if current is not None:
                    raise ConflictError("Event already exists.")
            else:
                stored = json.loads(current) if current else None
                if stored is None or stored["revision"] != expected_revision:
                    raise ConflictError("Revision changed.")
                if expected_progress is None:
                    expected_progress = state.get("progressVersion", 0)
                if stored.get("progressVersion", 0) != expected_progress:
                    raise ConflictError("Usher progress changed.")
            self._items[key] = body

    def delete_event(self, event_id: str) -> None:
        with self._lock:
            for key in [k for k in self._items if k[0] == f"EVENT#{event_id}"]:
                del self._items[key]

    def put_proposal(self, proposal: dict) -> None:
        key = (f"EVENT#{proposal['eventId']}", f"PROPOSAL#{proposal['proposalId']}")
        body = _dump(proposal)
        with self._lock:
            if key in self._items:
                raise ConflictError("Proposal ID already used.")
            self._items[key] = body

    def get_proposal(self, event_id: str, proposal_id: str) -> dict | None:
        raw = self._items.get((f"EVENT#{event_id}", f"PROPOSAL#{proposal_id}"))
        return json.loads(raw) if raw else None

    def reserve_message(self, event_id: str, key: str, revision: int) -> str | None:
        """Claim one attempt, or return the status of the previous attempt."""
        pk = f"EVENT#{event_id}"
        with self._lock:
            state = self._items.get((pk, "STATE"))
            if not state or json.loads(state)["revision"] != revision:
                raise ConflictError("Revision changed.")
            message = (pk, f"MESSAGE#{key}")
            if message in self._items:
                return self._items[message]
            self._items[message] = "pending"
            return None

    def finish_message(self, event_id: str, key: str, status: str) -> None:
        with self._lock:
            message = (f"EVENT#{event_id}", f"MESSAGE#{key}")
            if self._items.get(message) == "pending":
                self._items[message] = status


class FileStore(MemoryStore):
    """MemoryStore persisted to one JSON file, so the dev server survives restarts."""

    def __init__(self, path: str | os.PathLike) -> None:
        super().__init__()
        self.path = Path(path)
        if self.path.exists():
            raw = json.loads(self.path.read_text(encoding="utf-8"))
            self._items = {tuple(k.split("|", 1)): v for k, v in raw.items()}

    def _flush(self) -> None:
        self.path.parent.mkdir(parents=True, exist_ok=True)
        tmp = self.path.with_suffix(".tmp")
        tmp.write_text(json.dumps({"|".join(k): v for k, v in self._items.items()}), encoding="utf-8")
        os.replace(tmp, self.path)

    def put_state(self, state: dict, expected_revision: int | None, *, expected_progress: int | None = None) -> None:
        super().put_state(state, expected_revision, expected_progress=expected_progress)
        with self._lock:
            self._flush()

    def put_proposal(self, proposal: dict) -> None:
        super().put_proposal(proposal)
        with self._lock:
            self._flush()

    def delete_event(self, event_id: str) -> None:
        super().delete_event(event_id)
        with self._lock:
            self._flush()

    def reserve_message(self, event_id: str, key: str, revision: int) -> str | None:
        old = super().reserve_message(event_id, key, revision)
        if old is None:
            with self._lock:
                self._flush()
        return old

    def finish_message(self, event_id: str, key: str, status: str) -> None:
        super().finish_message(event_id, key, status)
        with self._lock:
            self._flush()


class DynamoStore:
    def __init__(self, table_name: str, endpoint: str | None, local_mode: bool = True) -> None:
        import boto3

        if local_mode:
            host = urlparse(endpoint or "").hostname
            if not endpoint or host not in LOCAL_HOSTS:
                raise RuntimeError(f"Local mode refuses DynamoDB endpoint {endpoint!r}. "
                                   "Set SHAADIOS_DDB_ENDPOINT to DynamoDB Local.")
        kwargs = {"region_name": os.environ.get("AWS_REGION", "ap-south-1")}
        if endpoint:
            kwargs["endpoint_url"] = endpoint
        if local_mode:
            kwargs["aws_access_key_id"] = os.environ.get("AWS_ACCESS_KEY_ID", "local")
            kwargs["aws_secret_access_key"] = os.environ.get("AWS_SECRET_ACCESS_KEY", "local")
        self.client = boto3.client("dynamodb", **kwargs)
        self.table = table_name

    def ensure_table(self) -> None:
        existing = self.client.list_tables().get("TableNames", [])
        if self.table in existing:
            return
        self.client.create_table(
            TableName=self.table,
            AttributeDefinitions=[{"AttributeName": "pk", "AttributeType": "S"},
                                  {"AttributeName": "sk", "AttributeType": "S"}],
            KeySchema=[{"AttributeName": "pk", "KeyType": "HASH"},
                       {"AttributeName": "sk", "KeyType": "RANGE"}],
            BillingMode="PAY_PER_REQUEST",
        )
        self.client.get_waiter("table_exists").wait(TableName=self.table)

    def _get(self, pk: str, sk: str) -> dict | None:
        res = self.client.get_item(TableName=self.table, Key={"pk": {"S": pk}, "sk": {"S": sk}},
                                   ConsistentRead=True)
        item = res.get("Item")
        return json.loads(item["body"]["S"]) if item else None

    def get_state(self, event_id: str) -> dict | None:
        return self._get(f"EVENT#{event_id}", "STATE")

    def put_state(self, state: dict, expected_revision: int | None, *, expected_progress: int | None = None) -> None:
        from botocore.exceptions import ClientError

        item = {"pk": {"S": f"EVENT#{state['eventId']}"}, "sk": {"S": "STATE"},
                "progressVersion": {"N": str(state.get("progressVersion", 0))},
                "revision": {"N": str(state["revision"])}, "body": {"S": _dump(state)}}
        if expected_revision is None:
            cond, values = "attribute_not_exists(pk)", None
        else:
            # A concurrent tick must survive a planner write based on the same chart.
            # Legacy rows have no progressVersion until their first successful write.
            if expected_progress is None:
                expected_progress = state.get("progressVersion", 0)
            progress = "progressVersion = :progress"
            if expected_progress == 0:
                progress = f"({progress} OR attribute_not_exists(progressVersion))"
            cond = "revision = :expected AND " + progress
            values = {":expected": {"N": str(expected_revision)}, ":progress": {"N": str(expected_progress)}}
        kwargs = {"TableName": self.table, "Item": item, "ConditionExpression": cond}
        if values:
            kwargs["ExpressionAttributeValues"] = values
        try:
            self.client.put_item(**kwargs)
        except ClientError as exc:
            if exc.response["Error"]["Code"] == "ConditionalCheckFailedException":
                raise ConflictError("Revision changed.") from exc
            raise

    def delete_event(self, event_id: str) -> None:
        pk = f"EVENT#{event_id}"
        res = self.client.query(TableName=self.table, KeyConditionExpression="pk = :pk",
                                ExpressionAttributeValues={":pk": {"S": pk}},
                                ProjectionExpression="pk, sk")
        for item in res.get("Items", []):
            self.client.delete_item(TableName=self.table, Key={"pk": item["pk"], "sk": item["sk"]})

    def put_proposal(self, proposal: dict) -> None:
        from botocore.exceptions import ClientError

        item = {"pk": {"S": f"EVENT#{proposal['eventId']}"},
                "sk": {"S": f"PROPOSAL#{proposal['proposalId']}"},
                "body": {"S": _dump(proposal)}}
        try:
            self.client.put_item(TableName=self.table, Item=item,
                                 ConditionExpression="attribute_not_exists(pk)")
        except ClientError as exc:
            if exc.response["Error"]["Code"] == "ConditionalCheckFailedException":
                raise ConflictError("Proposal ID already used.") from exc
            raise

    def get_proposal(self, event_id: str, proposal_id: str) -> dict | None:
        return self._get(f"EVENT#{event_id}", f"PROPOSAL#{proposal_id}")

    def reserve_message(self, event_id: str, key: str, revision: int) -> str | None:
        """Check the revision and reserve the send in one transaction."""
        from botocore.exceptions import ClientError

        pk = {"S": f"EVENT#{event_id}"}
        message = {"pk": pk, "sk": {"S": f"MESSAGE#{key}"}}
        try:
            self.client.transact_write_items(TransactItems=[
                {"ConditionCheck": {
                    "TableName": self.table, "Key": {"pk": pk, "sk": {"S": "STATE"}},
                    "ConditionExpression": "revision = :r",
                    "ExpressionAttributeValues": {":r": {"N": str(revision)}},
                }},
                {"Put": {
                    "TableName": self.table, "Item": {**message, "outcome": {"S": "pending"}},
                    "ConditionExpression": "attribute_not_exists(pk)",
                }},
            ])
            return None
        except ClientError as exc:
            if exc.response["Error"]["Code"] != "TransactionCanceledException":
                raise
            item = self.client.get_item(TableName=self.table, Key=message, ConsistentRead=True).get("Item")
            if item:
                return item["outcome"]["S"]
            raise ConflictError("Cannot reserve this revision.") from exc

    def finish_message(self, event_id: str, key: str, status: str) -> None:
        self.client.update_item(
            TableName=self.table, Key={"pk": {"S": f"EVENT#{event_id}"}, "sk": {"S": f"MESSAGE#{key}"}},
            UpdateExpression="SET outcome = :new", ConditionExpression="outcome = :pending",
            ExpressionAttributeValues={":pending": {"S": "pending"}, ":new": {"S": status}},
        )


_store = None


def get_store():
    """Pick a backend from SHAADIOS_STORE = dynamodb | file | memory (default file)."""
    global _store
    if _store is None:
        kind = os.environ.get("SHAADIOS_STORE", "file")
        if kind == "dynamodb":
            _store = DynamoStore(
                os.environ.get("SHAADIOS_TABLE", "shaadios-local"),
                os.environ.get("SHAADIOS_DDB_ENDPOINT"),
                local_mode=os.environ.get("SHAADIOS_LOCAL", "1") == "1",
            )
        elif kind == "memory":
            _store = MemoryStore()
        else:
            default = Path(__file__).resolve().parents[2] / ".local" / "shaadios-store.json"
            _store = FileStore(os.environ.get("SHAADIOS_FILE", default))
    return _store


def set_store(store) -> None:
    global _store
    _store = store
