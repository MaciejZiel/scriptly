#!/data/data/com.termux/files/usr/bin/bash
# Supervisor for Scriptly: restarts it 5 s after it exits. Copy to ~/services/.
while true; do
  ~/scriptly/deploy/termux/start.sh >> ~/services/logs/scriptly.log 2>&1
  sleep 5
done
