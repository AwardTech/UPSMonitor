# AwardTech UPS Monitor

A lightweight, read-only UPS monitoring dashboard for [Cockpit](https://cockpit-project.org/) on Linux. It reads telemetry from a Network UPS Tools (NUT) server using `upsc` and presents the information in the Cockpit web interface.

**Project:** UPS Monitor  
**Maintainer:** Award Technical Services  
**Repository:** https://github.com/AwardTech/UPSMonitor

## Dashboard preview

![UPS Monitor dashboard](docs/ups-monitor-preview.jpg)

The screenshot uses an anonymised example NUT server name and has the UPS serial number redacted.

## Features

- Cockpit dashboard for a NUT-managed UPS
- Live UPS status and telemetry, including battery, input and output information when reported by the NUT driver
- Configurable NUT host, port and UPS identifier
- Configurable polling interval
- Optional automatic reconnection/polling after a connection failure
- Manual Refresh control
- Connection status and last-update indication
- Configuration stored separately from the application files

The information shown depends on the capabilities and variables exposed by the connected UPS and its NUT driver. A field that the UPS does not report may be shown as unavailable.

## Scope and security

UPS Monitor is intended for **monitoring only**. It does not issue UPS commands, change UPS settings, initiate tests, or perform shutdown operations. Use a dedicated NUT administration client, such as NUTDesk, for supported control and configuration tasks.

The plugin runs `upsc` on the Cockpit host. It does not send the configured username or password to the browser. The optional `username` and `password` entries are retained in the configuration format for possible future authenticated functionality; they are not currently used by the monitoring dashboard. Monitoring with `upsc` normally uses the NUT server's read-only access and does not require these credentials.

Protect the configuration file because it may contain credentials entered by an administrator. The installer sets its owner to `root:root` and permissions to `0600`.

## Requirements

- A Linux system running Cockpit
- Python 3 (used by the configuration helper)
- The NUT client utility `upsc`, available at `/usr/bin/upsc`
- Network access from the Cockpit host to the NUT server, normally TCP port `3493`
- A configured and running NUT server exposing the selected UPS

This release has been developed and tested on RHEL 9.9. Other distributions may use different package names, paths, or SELinux policies and have not been validated as part of this release.

## Installation

Download or clone this repository on the Cockpit host, then run the installer from the repository directory:

```bash
sudo bash ./install.sh
```

The installer installs:

- Cockpit plugin files to `/usr/share/cockpit/upsmonitor/`
- The configuration reader to `/usr/libexec/upsmonitor-config`
- A sample configuration to `/etc/cockpit/upsmonitor.conf` **only if that file does not already exist**

It does not install or configure the NUT server, alter NUT server settings, or enable UPS control operations.

After installation, configure the connection as described below, then refresh Cockpit in your browser. A hard refresh (Ctrl+F5) may be needed to reload cached plugin files.

## Configuration

The configuration file is:

```text
/etc/cockpit/upsmonitor.conf
```

It is deliberately stored under `/etc/cockpit/`, rather than in `/usr/share/cockpit/upsmonitor/`. The `/usr/share` directory contains application files that are replaced during plugin upgrades; `/etc` is the system configuration location. Keeping the settings separate allows an upgrade to replace the plugin without overwriting the administrator's connection settings.

Edit the file with your preferred text editor, for example:

```bash
sudoedit /etc/cockpit/upsmonitor.conf
```

Example:

```ini
[connection]
host=nut-server.example.lan
port=3493
ups=myups
polling_interval=60
reestablish_connection=true
username=
password=
```

### Settings

| Setting | Description | Default / valid values |
|---|---|---|
| `host` | Hostname or IP address of the NUT server | Set this to your NUT server |
| `port` | NUT server TCP port | `3493`; valid range 1–65535 |
| `ups` | UPS identifier configured on the NUT server | Set this to the name returned by `upsc -l <server>` |
| `polling_interval` | Time between automatic status checks | `60` seconds; valid range 5–3600 |
| `reestablish_connection` | Continue polling after a connection failure | `true` or `false` |
| `username` | Optional NUT username reserved for future authenticated operations | Blank by default; not currently used |
| `password` | Optional NUT password reserved for future authenticated operations | Blank by default; not currently used |

If a password is entered, it should match the password configured for that user in the NUT server's `upsd.users` file. The installer does not read credentials from the NUT server and does not retrieve or populate them automatically.

### Reconnection behaviour

- `true`: the dashboard continues attempting to read UPS status at the configured interval after a connection failure.
- `false`: automatic polling stops after a connection failure. The Refresh button remains available for a manual retry.

### Verify the configuration

Run the helper on the Cockpit host:

```bash
sudo /usr/libexec/upsmonitor-config
```

It prints the validated connection settings as JSON. The username and password are intentionally excluded from this output.

## Updating

Run the installer from the newer release in the same way:

```bash
sudo bash ./install.sh
```

The installer replaces the plugin application files and configuration helper. If `/etc/cockpit/upsmonitor.conf` already exists, it is preserved. The installer does not overwrite existing connection settings with the sample file.

## Troubleshooting

- **Dashboard cannot connect:** confirm that `upsc <ups>@<host>:<port>` works from the Cockpit host and that TCP port `3493` is reachable.
- **UPS not found:** check the UPS identifier configured on the NUT server. `upsc -l <host>` lists the UPS names exposed by that server.
- **Configuration error:** run `sudo /usr/libexec/upsmonitor-config` and correct any reported setting errors.
- **No telemetry for a field:** the variable may not be supported or reported by the UPS driver.
- **Dashboard appears unchanged after upgrade:** perform a hard browser refresh (Ctrl+F5).

## Uninstallation

The installer does not currently provide an automatic uninstaller. To remove the plugin manually, remove its application directory and helper:

```bash
sudo rm -rf /usr/share/cockpit/upsmonitor
sudo rm -f /usr/libexec/upsmonitor-config
```

The configuration file `/etc/cockpit/upsmonitor.conf` is intentionally left in place so that settings are not accidentally lost. Remove it separately only if you are sure it is no longer needed.

## Contributing and support

Issues and suggestions can be submitted through the repository's GitHub issue tracker.

## Licence

This project is released under the [MIT License](LICENSE).
