# CPS-LAI-01 physical evidence capture

This recorder is an isolated, read-only companion to the historical `CPS-01-AdapterV2` flow. It does not replace or modify that flow, publish MQTT, calculate OEE, assign Entry/Exit semantics, or perform OPC UA writes.

It monitors only `G1BG1`, `G1BG2`, `G1BG3`, `C2BG1`, `C2BG2`, and `C2BG3`. Each run creates a new JSONL file and records the first value observed for each tag plus subsequent value or StatusCode changes.

## Laboratory start

Keep `ALLOW_OPCUA_WRITES=false`. Choose a new run ID and an absolute evidence directory separate from existing logs:

```powershell
$env:ALLOW_OPCUA_WRITES='false'
$env:OPCUA_ENDPOINT='opc.tcp://192.168.1.10:4840'
$env:CPS_LAI_01_EVIDENCE_DIR='C:\acsm-evidence\cpslai1'
Set-Location node-red\lai
node tools\capture-cps-lai-01-evidence.mjs --run-id=LAI-YYYYMMDD-01
```

Set the effective security mode, policy and credentials through `OPCUA_SECURITY_MODE`, `OPCUA_SECURITY_POLICY`, `OPCUA_USERNAME`, and `OPCUA_PASSWORD` when required by the laboratory endpoint. Do not place credentials in the repository.

## Stop

Press `Ctrl+C` once and wait for `Capture ended`. Preserve the resulting `cpslai1-physical-evidence-<runId>.jsonl` file unchanged. A pre-existing filename causes startup to fail instead of appending to or overwriting an earlier run.

The operator must record physical actions separately and correlate them by time. The recorder intentionally leaves G1BG1/G1BG3 and C2BG3 semantics pending.
