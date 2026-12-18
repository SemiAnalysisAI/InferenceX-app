# HTX301 manual ingest API

`POST /api/internal/v1/htx301-ingests` accepts the small normalized result bundle produced after a
manual HTX301 benchmark. The benchmark host needs only the API URL and `HTX301_INGEST_SECRET`; it
must not receive database credentials or send executable ingest scripts.

The request must use `Content-Type: application/json` and a Bearer token. Its body is limited to
1 MiB and 256 result points:

```json
{
  "schema_version": 1,
  "started_at": "2026-12-14T04:48:54.000Z",
  "source": {
    "host": "node-1",
    "run_id": "044854_223965274",
    "ring": "ring1"
  },
  "results": [
    {
      "hw": "htx301-rack01",
      "model": "deepseek-r1",
      "infmax_model_prefix": "deepseek-r1",
      "framework": "vllm",
      "precision": "bf16",
      "spec_decoding": "none",
      "disagg": false,
      "is_multinode": false,
      "tp": 1,
      "pp": 8,
      "dcp_size": 1,
      "pcp_size": 1,
      "ep": 1,
      "dp_attention": "false",
      "isl": 1024,
      "osl": 1024,
      "conc": 1,
      "image": "local:vllm-skymizer-lpu",
      "tput_per_gpu": 0.778
    }
  ]
}
```

The server canonicalizes the payload and uses its SHA-256 digest as the ingest identity. A new
bundle returns `201`; a retry of the same logical payload returns `200` with
`already_ingested: true`. The client must retain its local pending file until it receives either
response. A timeout or any non-2xx response is retryable and must not change the benchmark's own
success status.

```bash
curl --fail-with-body \
  -H "Authorization: Bearer $HTX301_INGEST_SECRET" \
  -H 'Content-Type: application/json' \
  --data-binary @pending/sha256.json \
  http://inferencex-app-host:3000/api/internal/v1/htx301-ingests
```

Only fixed-sequence, single-node rows whose hardware maps to HTX301 are accepted. The server owns
mapping, database writes, materialized-view refresh, and cache invalidation.
