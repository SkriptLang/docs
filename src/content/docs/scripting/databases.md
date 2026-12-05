---
title: Variable Databases
sidebar:
    order: 1000
---

Skript saves global variables to one or more **databases**, which you set up in the `databases` section of `config.sk`.
This page covers every option, which kind of database to pick, and the pros and cons of each type. Most of the time, you'll never need to edit this unless you're worried about storing hundreds of thousands of variables at once.

> Changes to the `databases` section need a server restart. `/skript reload config` will not reload it.

## How databases work

Databases, or variable storages, are used by Skript as the method of saving your variables over server restarts. When you start a server, it reads all the variables from the listed storages and puts them in your server's RAM for you to quickly access. If you use [on demand loading](#loading-on-demand) it will only load things when you specifically tell it to, which is good for things like player data that only needs to be loaded when a player is online.

When you set variables, changes are saved to the storage within a few moments, so hard crashes only lose maybe a second or so of changes and soft crashes don't lost anything. (there's some cases where you might lose a few specific changes made within the last 5 minutes, but that's rare!). 

Each variable is saved in exactly **one** database. Databases are checked from top to bottom, and a variable goes to the first one whose `prefix` its name starts with. For example, a prefix of `db_` would store `{db_money::%player%}` but not `{sqldb_var}` or `{money::%player%}`. A database without a `prefix` takes every variable, so it belongs **last**, as the catch-all.

Variables whose names start with `-`, such as `{-cooldown::%player%}`, are never saved.

```yaml
# a simple sqlite playerdata storage + a catch-all csv storage.
databases:
	player data:          # checked first: variables starting with "player::"
		type: sqlite
		prefix: player::
		file: ./plugins/Skript/players.db

	default:              # checked last: everything else
		type: CSV
		file: ./plugins/Skript/variables.csv
		backup interval: 2 hours
``` 

## Choosing a type

Please note, the type of database you use has **NO IMPACT** on how fast Skript will read and write variables in your scripts. That's always the same. This is a comparison more about how much additional stress using each type puts on your server's CPU.

Different types of storage have different strengths and weaknesses, which the rest of this section will go into detail on. But to summarize:
- CSV is fastest and easiest overall, and is the default. It can't do on demand loading and starts to struggle above a few hundred thousand variables, though.
- SQLite is nearly identical to CSV in performance, but slightly more expensive. However, it can do on demand loading and scales better than CSV databases.
- MySQL is different from the other two in that it uses a separate SQL server, which many hosts supply for free. This can move some work and memory usage off your server itself, but requires more setup and may be a bit slower to respond if it is not on the same machine. It also supports on demand and scales well, but is slightly more expensive overall. It also has a limit on variable name length at 768 characters.

| | CSV (flat file) | SQLite | MySQL / MariaDB |
|---|---|---|---|
| Setup | None | None | A running database server, a database and a user |
| Main-thread cost | Same | Same | Same |
| Saving cost | Low | Low | Lowest, but the database server does the work instead |
| Load at startup | Fast | ~10% faster than CSV  | ~15% faster than CSV |
| Size on disk | Smallest | About the same as CSV | About 40% larger than CSV, plus ~30 MB |
| Loading on demand | No | Yes | Yes |
| Readable by other programs | As text, but don't edit it while the server runs | Any SQLite tool | Any MySQL client |
| Shared between servers | No | No | No (each server needs its own table) |

### CSV (flat file)

The default. A text file with one variable per line.

**Pros**
- Nothing to set up.
- Lowest total CPU (unless you can move MySQL to a different machine).
- Smallest file. Easy to inspect, back up and copy.

**Cons**
- Rewrites and compacts the whole file every so often, which makes some short-lived garbage on large files.
- Can't load on demand. Everything is loaded at startup, so a very large file means a longer start and more memory.

### SQLite

A single SQLite database file (not a sql server!).

**Pros**
- Nothing to set up, like CSV.
- Can [load on demand](#loading-on-demand).
- Any SQLite tool can read the variables.
- Slightly faster to load and stop than CSV on large sets.

**Cons**
- More saving CPU than CSV for new variables and deletes.
- The file doesn't shrink after you delete a lot of variables.
- Keeps two extra files next to it while running (`-wal` and `-shm`). Don't delete them or copy the file without them.

### MySQL / MariaDB

A table on a database server. Works with MySQL 8.0+ and MariaDB 10.2.2+. (`mysql` and `mariadb` are the same type).

**Pros**
- Fastest load and stop on large sets.
- Least saving work inside the Minecraft server.
- Can [load on demand](#loading-on-demand).
- Fits setups that already run a database server, with its own backups and tools.

**Cons**
- Only supports variable names up to 768 characters long.
- Needs a database server, set up and running before Minecraft starts.
- Not faster overall: the database server does about the same work for every change
  (roughly 12 µs of its CPU per changed variable on a desktop CPU). Scripts that change thousands of variables a second keep it busy.
- Largest on disk.
- **Can't be shared between servers.** Two servers saving to one table overwrite each other's changes, and Skript warns if it sees this.


#### Limits
- A variable's name can be up to 768 characters long.
- A value can be up to about half the server's `max_allowed_packet`: about 32 MB on MySQL, 8 MB on MariaDB.
  A variable that doesn't fit is reported and kept in memory until the server stops, but never saved.

#### SQL Tips 
- MySQL 8 keeps a binary log of every change by default, which adds about a fifth to its work. If you don't use replication or point-in-time recovery, you can turn it off with `disable_log_bin` in the database server's config.

> **Benchmarks:** at 1 million variables, all three used the same main-thread time under 500 writes per tick, about
> 40% less than Skript 2.17.1.

## Options

### Every type

| Option | Default | |
|---|---|---|
| `type` | required | `CSV` (also `file`, `flatfile`), `sqlite`, `mysql`, `mariadb`, or `disabled`. `disabled` ignores the database as if it wasn't there. |
| `prefix` | none (every variable) | Which variables this database saves, by how their names start. Separate several with commas: `prefix: kills::, deaths::, data_`. |
| `backup interval` | `0` (off) | How often to write a backup, such as `2 hours`. `0` or leaving it out turns backups off. |
| `backups to keep` | `-1` (keep all) | How many backups of this database to keep, deleting the oldest first. **`0` turns backups off and deletes all of this database's existing backups.** |

### prefix

Any variables starting with this prefix will be stored in this database. For example, a prefix ending in `::` saves a whole list: `prefix: kills::` saves `{kills::*}`. A database's prefix only takes variables that no database above it took, so `db_1::` following `db_` would never store anything, since the storage above it claimed everything.

One storage can have multiple prefixes it claims, too! Just list them out with commas: `kills::, deaths::`.

Prefixes are matched as plain text, ignoring case only if variable names are case-insensitive. Older versions used a regex `pattern`. Simple patterns are converted for you, but more complex ones may need manual translation: see [Upgrading from 2.17](#upgrading-from-217).

### Backups

Backups go to `plugins/Skript/backups/variables/<database name>/`. They are always CSV files, whatever the database type, so any backup can be loaded by a CSV database. Unzip it first if `compress backups` is on. The global `compress backups` option (default `true`) gzips them to save disk space.

Note that with `backups to keep: -1` they pile up forever! So it's best to set a cap to it. I suggest maybe 10 or 20 to be safe.

### CSV and SQLite options

| Option | Default | |
|---|---|---|
| `file` | required | Where to save, absolute or relative to the server folder, such as `./plugins/Skript/variables.csv`. Each database needs its own file. |

### SQLite, MySQL and MariaDB options

| Option | Default | |
|---|---|---|
| `table` | `skript_variables` | The table to save in. You usually won't need to change this. Up to 58 letters, digits and underscores, not starting with a digit. Skript also makes a `<table>_meta` table. |
| `loading` | `startup` | `startup` loads everything when the server starts. `on demand` loads variables only when a script loads them. See [Loading on demand](#loading-on-demand). |

You only need `table` if something else already uses the default name in the same file or database. Two databases can't use the same table, and neither can two servers.

### MySQL and MariaDB

| Option | Default | |
|---|---|---|
| `host` | - | The database server's address, such as `localhost` or `db.example.com`. |
| `port` | `3306` | The port it listens on. |
| `database` | - | The database to put the table in. It must already exist. |
| `user` | - | The user to log in as. It needs to create and change tables and read and change rows in that database. |
| `password` | none | The user's password, kept in `config.sk` as plain text, so give Skript a user of its own for safety. |
| `ssl` | `preferred` | `disabled`, `preferred`, `required` or `verify`. See below. |

#### ssl

| Value | Encrypted | Checks the server is real | Use when |
|---|---|---|---|
| `disabled` | Never | No | The database runs on the same machine or a network you trust |
| `preferred` | If the server supports it | No | Default |
| `required` | Always, or connecting fails | No | You need encryption, with a self-signed certificate |
| `verify` | Always | Yes: Java must trust its certificate, which must name `host` | The safest. A self-signed certificate has to be added to Java's trust store first |

## Loading on demand

With `loading: on demand`, an SQLite or MySQL database doesn't load its variables at startup. Instead, scripts load the variables they need, and unload them when they're done.

```applescript
on join:
	load variables {player::%player's uuid%::*}
	send "You have %{player::%player's uuid%::coins}% coins" to player

on quit:
	unload variables {player::%player's uuid%::*}
```

| Syntax | What it does |
|---|---|
| `load variable[s] %objects%` | Loads them, and waits until they are loaded. The code after it runs later, usually within a tick. |
| `unload variable[s] %objects%` | Releases this hold on them. They're unloaded once nothing else holds them. |
| `force load variable[s] %objects% [within %timespan%]` | Loads them right now, freezing the server until they're loaded or the time runs out. Most loads take around 1-2 milliseconds. Default timeout is 250 ms, at most 5 seconds. |
| `force unload variable[s] %objects%` | Releases every hold on the variables. |
| `variable[s] %objects% (is\|are) [not] loaded` | Whether they can be used right now. |

**Rules**
- Every `load` needs a matching `unload`. Loads stack, so variables loaded in two places stay loaded until both unload them.
- Variables that aren't loaded can't be read or changed. Trying to is an error, and nothing is changed, so a script never mistakes unloaded data for an unset variable.
- Lists are loaded whole: loading `{player::%uuid%::*}` allows you to use any of its values, or any of its sublists!
- `force load` freezes the whole server while it waits. Use `load` wherever the code can wait.

**Pros**
- Much less memory and a much faster startup when you have lots of data that's only needed some of the time, like per-player data for players who aren't online.
- A player's data loads in a few milliseconds: For a 25 variable list, it takes about 6 ms on SQLite and 13 ms on MySQL on average, usually without a tick passing.

**Cons**
- Scripts have to load and unload explicitly, and every place that reads those variables has to be sure they're loaded.
- Addons that read or change those variables directly see them as unset until a script loads them, and their changes to unloaded variables are ignored.
- A little extra main-thread work for each access, to check that the variable is loaded.

**Good fit:** player data in its own database, loaded on join and unloaded on quit.
**Bad fit:** variables that many scripts read all the time, like server-wide settings.

## Examples

**Everything in one SQLite file**

```yaml
databases:
	default:
		type: sqlite
		file: ./plugins/Skript/variables.db
		backup interval: 2 hours
		backups to keep: 24
```

**Everything in MySQL**

```yaml
databases:
	default:
		type: mysql
		host: localhost
		database: skript
		user: skript
		password: change-me
		backup interval: 6 hours
		backups to keep: 8
```

**Player data on demand, everything else in a flat file**

```yaml
databases:
	players:
		type: sqlite
		prefix: player::
		file: ./plugins/Skript/players.db
		loading: on demand

	default:
		type: CSV
		file: ./plugins/Skript/variables.csv
		backup interval: 2 hours
```

## Switching types

<!-- TODO confirm the steps -->
To move your variables to another type, make the new database the one that owns them, and keep the old one in the list with a `prefix` that no variable starts with. On the next start, Skript loads both and moves every variable to the database that owns it. Once the server has started and saved, you can remove the old database.

```yaml
# moving from CSV to SQLite
databases:
	old file:
		type: CSV
		prefix: nothing-uses-this-
		file: ./plugins/Skript/variables.csv

	default:
		type: sqlite
		file: ./plugins/Skript/variables.db
```

Expect the first start to take longer, about 10s for 66,000 variables and 30s for 1 million on a Ryzen 5600X CPU.

## Upgrading from 2.17

- **`pattern` is now `prefix`.** When Skript updates `config.sk`, it converts simple patterns:
  - `.*`, `.+` and `(?!-).*` → no prefix (every variable);
  - `db_.*` → `prefix: db_`;
  - `(bank|tax).*` → `prefix: bank, tax`.D

  Patterns that can't be written as prefixes, such as `(?!x_).*` or `db[0-9]::.*`, are an error, and that database doesn't load or save until you replace them. To keep variables from being saved, start their names with `-` instead.
  
  Lists are loaded whole: load `{player::%uuid%::*}` to use anything in it.
- **Removed options:** `monitor changes`, `monitor interval`, and the global `variable changes until save`. They're ignored. Monitoring external changes is not supported (it's very unsafe to share a database) and changes until save is no longer how the flat file storage works.

- **The old SQLite and MySQL storages are gone.** They needed the SQLibrary plugin and didn't work on current servers. The new ones use a different table (`skript_variables`).
- **Going back to 2.17** works after a normal server stop. After a crash, 2.17 may bring back some variables that were deleted just before the crash.
