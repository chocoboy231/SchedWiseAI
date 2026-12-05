# SchedWiseAI on the school's online server (Railway builds this file from GitHub).
# server.js --hosted takes the port, the database file (on the Railway volume, mounted at /data)
# and its password (the variable SCHEDWISE_DB_PASSWORD) from Railway; see README.md, "Hosting on Railway".
FROM node:26-slim
WORKDIR /app
COPY . .
CMD ["node", "server/server.js", "--hosted"]
