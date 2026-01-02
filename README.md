# ROVPPS Node.js Discord Bot

A comprehensive Discord bot built with Node.js for managing ROBLOX group integrations, XP systems, rankings, and custom binds.

## 📋 Table of Contents

- [Features](#features)
- [Prerequisites](#prerequisites)
- [Installation](#installation)
- [Environment Configuration](#environment-configuration)
- [Database Setup](#database-setup)
- [Deployment](#deployment)
- [Project Structure](#project-structure)
- [Libraries & Dependencies](#libraries--dependencies)
- [Commands](#commands)
- [Troubleshooting](#troubleshooting)

---

## ✨ Features

- **Discord.js v14** - Latest Discord.js library for bot functionality
- **ROBLOX Integration** - Group management, promotions, and XP synchronization via noblox.js
- **Multiple Database Support** - SQLite3, MongoDB, MySQL
- **Redis Caching** - High-performance data caching with IORedis
- **Worker Pools** - Background task processing using Piscina & Workerpool
- **Slash Commands** - Modern Discord slash commands
- **Event System** - Custom event creation and management
- **Rank Binds** - Automatic role assignment based on ROBLOX group rank
- **XP System** - User XP tracking and level management
- **Custom Binds** - User-defined command bindings
- **Logging** - Comprehensive logging with worker-based async processing

---

## 📦 Prerequisites

- **Node.js** >= 18.x (v23 recommended)
- **npm** or **yarn** package manager
- **Discord Bot Token** - Get from [Discord Developer Portal](https://discord.com/developers/applications)
- **ROBLOX API Access** - Group ID and credentials for noblox.js
- **Database** - At least one of: SQLite3, MongoDB, or MySQL
- **Redis** (optional) - For caching and performance optimization

---

## 🚀 Installation

### 1. Clone & Install Dependencies

```bash
# Navigate to bot directory
cd bot

# Install dependencies
npm install
# or
yarn install
```

### 2. Set Up Environment Variables

Create a `.env` file in the `bot/` directory with required variables (see [Environment Configuration](#environment-configuration) section).

### 3. Database Setup

The bot automatically initializes the database on first run. Choose your database backend in `.env`:

- **SQLite3** (default) - No setup needed, file-based database
- **MongoDB** - Requires MongoDB connection string
- **MySQL** - Requires MySQL server setup

### 4. Run the Bot

```bash
# Development mode (watch for changes)
npm run dev

# Production mode
npm start

# Using nodemon (auto-restart on file changes)
npm run nodemon
```

---

## 🔧 Environment Configuration

Create a `.env` file in the `bot/` directory with the following variables:

```env
# Discord Bot Configuration
TOKEN=your_discord_bot_token_here

# Database Selection & Configuration
# Choose one: "sqlite", "mongodb", "mysql"
DATABASE_TYPE=sqlite

# SQLite3 (File-based, no server needed)
SQLITE_PATH=./data/rovpps.db

# MongoDB Configuration
MONGODB_URI=mongodb://username:password@localhost:27017/rovpps
MONGODB_DB_NAME=rovpps

# MySQL Configuration
MYSQL_HOST=localhost
MYSQL_USER=root
MYSQL_PASSWORD=your_password
MYSQL_DATABASE=rovpps

# Redis Configuration (Optional but recommended for caching)
REDIS_HOST=localhost
REDIS_PORT=6379
REDIS_PASSWORD=

# ROBLOX API Configuration
ROBLOX_GROUP_ID=your_group_id
ROBLOX_USERNAME=bot_account_username
ROBLOX_PASSWORD=bot_account_password
ROBLOX_COOKIE=.ROBLOSECURITY_cookie

# Dashboard Configuration
DASHBOARD_URL=https://rovpps.xyz/dashboard
SUPPORT_URL=https://rovpps.xyz/dashboard/support

# Bot Configuration
BOT_PREFIX=!
DEFAULT_SHARD_COUNT=1
```

### Environment Variables Explained

| Variable | Purpose | Example |
|----------|---------|---------|
| `TOKEN` | Discord bot authentication token | `MTk4NjIyNDgzNzk4MTk...` |
| `DATABASE_TYPE` | Primary database backend | `mongodb` |
| `ROBLOX_GROUP_ID` | ROBLOX group to manage | `12345678` |
| `ROBLOX_COOKIE` | ROBLOSECURITY cookie for API calls | `.ROBLOSECURITY=xxx` |
| `REDIS_HOST` | Redis server hostname | `localhost` |
| `DASHBOARD_URL` | Dashboard web interface URL | `https://rovpps.xyz/dashboard` |

---

## 💾 Database Setup

### SQLite3 (Recommended for Small/Medium Servers)

```javascript
// Automatic setup on first run
// Database file location: ./data/rovpps.db
// No additional configuration needed
```

### MongoDB (Recommended for Large Deployments)

```bash
# Install MongoDB locally or use MongoDB Atlas (cloud)
# Create cluster and get connection string from Atlas

# In .env:
DATABASE_TYPE=mongodb
MONGODB_URI=mongodb+srv://username:password@cluster.mongodb.net/rovpps
MONGODB_DB_NAME=rovpps
```

### MySQL (Recommended for Shared Hosting)

```bash
# Create database
mysql -u root -p
CREATE DATABASE rovpps;
EXIT;

# In .env:
DATABASE_TYPE=mysql
MYSQL_HOST=your_mysql_host
MYSQL_USER=your_username
MYSQL_PASSWORD=your_password
MYSQL_DATABASE=rovpps
```

---

## 🐳 Docker Deployment

### Using Docker (Recommended for Production)

#### 1. Build Docker Image

```bash
docker build -t rovpps-bot .
```

#### 2. Run with Docker

```bash
docker run -d \
  --name rovpps-bot \
  -e TOKEN=your_token \
  -e DATABASE_TYPE=mongodb \
  -e MONGODB_URI=mongodb://... \
  -e ROBLOX_GROUP_ID=12345 \
  rovpps-bot
```

#### 3. Using Docker Compose (Recommended)

Create `docker-compose.yml`:

```yaml
version: '3.8'

services:
  bot:
    build: .
    container_name: rovpps-bot
    restart: always
    environment:
      TOKEN: ${TOKEN}
      DATABASE_TYPE: mongodb
      MONGODB_URI: ${MONGODB_URI}
      ROBLOX_GROUP_ID: ${ROBLOX_GROUP_ID}
      REDIS_HOST: redis
    depends_on:
      - redis
      - mongo
    networks:
      - rovpps-network

  redis:
    image: redis:7-alpine
    container_name: rovpps-redis
    restart: always
    networks:
      - rovpps-network

  mongo:
    image: mongo:6
    container_name: rovpps-mongo
    restart: always
    environment:
      MONGO_INITDB_DATABASE: rovpps
    networks:
      - rovpps-network

networks:
  rovpps-network:
    driver: bridge
```

Run with Docker Compose:

```bash
docker-compose up -d
```

---


### Replit

1. Import GitHub repository
2. Create `.env` file with variables
3. Run `npm install && npm start`

---

## 📁 Project Structure

```
bot/
├── commands/                    # Slash commands organized by category
│   ├── binds/                   # Custom bind commands
│   ├── event/                   # Event management
│   ├── groups/                  # Group management
│   ├── user/                    # User commands
│   ├── utility/                 # Utility commands (promote, demote, etc)
│   └── initial/                 # Initial setup commands
├── database/                    # Database handlers
│   ├── mongodbconstuctor.js     # MongoDB connector
│   ├── sqlite3dataconstructor.js # SQLite3 connector -> Updated to MySQL
│   ├── mysql.js                 # MySQL connector
│   └── redis.js                 # Redis cache handler
├── workers/                     # Background task workers
│   ├── rankactionworkers.js     # Rank action processing
│   ├── rankbinds_subworker.js   # Rank bind processing
│   ├── custombinds_subworker.js # Custom bind processing
│   ├── updateWorker.js          # Update processing
│   └── logWorker.js             # Logging worker
├── index.js                     # Main bot entry point
├── package.json                 # Dependencies & scripts
├── Dockerfile                   # Docker configuration
├── nodemon.json                 # Nodemon config for development
└── logger.js                    # Logging initialization
```

---

## 📚 Libraries & Dependencies

### Core Dependencies

| Library | Version | Purpose |
|---------|---------|---------|
| **discord.js** | ^14.25.1 | Discord bot framework |
| **noblox.js** | ^6.2.0 | ROBLOX API integration |
| **axios** | ^1.13.2 | HTTP client for API calls |
| **dotenv** | ^17.2.3 | Environment variable management |
| **express** | ^5.2.1 | Web server framework |

### Database Libraries

| Library | Version | Purpose |
|---------|---------|---------|
| **mongodb** | ^7.0.0 | MongoDB driver |
| **mysql2** | ^3.15.3 | MySQL database driver |
| **sqlite3** | ^5.1.7 | SQLite database driver |
| **ioredis** | ^5.8.2 | Redis client (high performance) |
| **redis** | ^5.10.0 | Alternative Redis client |

### Worker & Async Libraries

| Library | Version | Purpose |
|---------|---------|---------|
| **piscina** | ^5.1.4 | Worker pool for background tasks |
| **workerpool** | ^10.0.1 | Task-based worker pool |

### Authentication & Security

| Library | Version | Purpose |
|---------|---------|---------|
| **openid-client** | ^6.8.1 | OpenID Connect client |
| **cookie-parser** | ^1.4.7 | Cookie parsing middleware |

### Utilities

| Library | Version | Purpose |
|---------|---------|---------|
| **node-fetch** | ^3.3.2 | Fetch API for Node.js |
| **patch-package** | ^8.0.1 | Apply patches to dependencies |

---

## 🎮 Commands Overview

### Initialization Commands

```
/init - Initialize bot for guild
/init-all - Initialize all settings
/removeinit - Remove initialization
```

### User Management

```
/verify - Verify user identity
/update - Update user information
/update-all - Update all users
```

### Ranking System

```
/promote - Promote user in ROBLOX group
/demote - Demote user in ROBLOX group
/setrank - Set specific rank for user
```

### Binds & Automation

```
/rankbinds - Manage rank binds (auto-role on rank)
/custombinds - Create custom command binds
/groupbinds - Manage group binds
```

### XP System

```
/xp - Check user XP
/xpbinds - Manage XP binds
```

### Utility

```
/status - Check bot status
/getrole - Get role information
```

---

## 🐛 Troubleshooting

### Bot Not Responding

1. Check if bot is online: `/status`
2. Verify Discord token in `.env`
3. Check bot permissions in server
4. Restart bot: `Ctrl+C` then `npm start`

### Database Connection Failed

```
Error: ECONNREFUSED

Solutions:
1. Verify database is running
2. Check connection string in .env
3. Verify credentials (username/password)
4. Check firewall rules (port 27017 for MongoDB, 3306 for MySQL)
```

### Redis Connection Issues

```
Error: ECONNREFUSED 127.0.0.1:6379

Solutions:
1. Redis is optional - bot works without it
2. To enable: Install Redis and set REDIS_HOST in .env
3. Remove REDIS_HOST from .env to disable caching
```

### Worker Thread Errors

```
Error: Worker thread crash

Solutions:
1. Check worker logs in console
2. Increase available memory: NODE_OPTIONS=--max-old-space-size=4096
3. Reduce worker count in logger.js
```

### ROBLOX API Errors

```
Error: Invalid credentials

Solutions:
1. Verify ROBLOX_GROUP_ID is correct
2. Update ROBLOX_COOKIE (expires periodically)
3. Check group permissions for bot account
4. Ensure bot account has necessary group rank
```

---

## 📖 Additional Resources

- [Discord.js Documentation](https://discord.js.org)
- [noblox.js Documentation](https://nobloxjs.org)
- [MongoDB Guide](https://docs.mongodb.com)
- [Support Portal](https://rovpps.xyz/dashboard/support)
- [Dashboard](https://rovpps.xyz/dashboard)

---

## 📝 License

See LICENSE file for details.

## 🤝 Support

For issues or questions:
1. Check troubleshooting section above
2. Visit [Support Dashboard](https://rovpps.xyz/dashboard/support)
3. Check logs in bot console
4. Open issue on GitHub

---

**Last Updated:** January 2, 2026
**Bot Version:** 1.0.0
