# Local agent jam (MCP)

PULSE includes a local Unix-domain socket. It does not listen on the network. It is restricted to the operating-system user; the musician explicitly grants the selected stopped track with MCP in the PULSE interface. Grants are session-local and tied to the actual pattern. Editing a granted pattern as a musician revokes the grant. Opening PULSE does not start microphone analysis or external playback.

Use Python 3 to run the source-checkout MCP stdio bridge:

```sh
python3 scripts/pulse_mcp.py
```

For an MCP client, configure the command as your Python 3 executable and the argument as the absolute path to the script in your checkout. The default socket path on macOS matches the public PULSE application-data directory; if you deliberately configure another socket, set the same absolute `PULSE_JAM_SOCKET` environment variable for PULSE and the bridge. The bridge uses only the Python standard library. Start PULSE manually, then explicitly assign a stopped lane before sending tool calls.

The tools provide session status, assigned-track pattern loads, playback/stop, track-specific harmony, voice selection and optional one-shot CHECK. Voice changes have engine-specific and transport constraints. A pattern load replaces only an assigned stopped lane and is an intentional musical edit; save your project as appropriate. MCP cannot toggle AUTO Listen or activate unassigned lanes. Analysis is advisory; external beat scheduling is refused until validated. No model or Python analysis runtime is provided; for CHECK see [local CHECK setup](../scripts/check-local.md).

This is a local agent jam interface, not a remote service or automatic co-composer. Disconnect clients you do not trust: the socket is accessible to programs running as your operating-system user, and track grants authorize all such local clients for that lane. Do not expose the socket to a network.
