# Expo Go Setup Guide for Mobile App

## Quick Start

### 1. **Prerequisites**
- Expo Go app installed on your phone (download from App Store or Google Play)
- Backend API running: `npm run dev` in `/backend`
- **Mosquitto MQTT running with WebSocket enabled on port 9001** (see MOSQUITTO_SETUP.md for full setup)
- Computer and phone on the same WiFi network
- MySQL running (XAMPP)

### 2. **Configure Network Connection**

The mobile app needs to connect to your computer's backend API and MQTT broker.

#### **Option A: For Physical Device (Recommended)**
1. Get your computer's IP address:
   - **Windows**: Open Command Prompt, type `ipconfig`, look for IPv4 Address (e.g., 192.168.x.x)
   - **Mac/Linux**: Terminal, type `ifconfig`, look for inet

2. Update `mobile-app/src/config.js`:
   ```javascript
   export const API_URL = 'http://YOUR_IP_ADDRESS:5000/api';
   export const MQTT_BROKER_WS_URL = 'ws://YOUR_IP_ADDRESS:9001';
   ```
   Example: `http://192.168.1.100:5000/api`

#### **Option B: For Android Emulator**
The emulator can often reach localhost via `10.0.2.2`:
```javascript
export const API_URL = 'http://10.0.2.2:5000/api';
export const MQTT_BROKER_WS_URL = 'ws://10.0.2.2:9001';
```

### 3. **Ensure All Services Running**

Before starting the mobile app, start these services in separate terminals:

```bash
# Terminal 1 - Backend API
cd backend
npm run dev

# Terminal 2 - Mosquitto MQTT (see MOSQUITTO_SETUP.md for details)
# Windows Command Prompt (as Administrator)
net start mosquitto
# Or manually: mosquitto.exe

# Terminal 3 - MySQL (use XAMPP Control Panel)
# Just click "Start" for Apache and MySQL

# Terminal 4 - Mobile App
cd mobile-app
npm install
npm start
```

### 3. **Start the Mobile App**

```bash
cd mobile-app
npm install
npm start
```

You'll see a QR code in the terminal. Scan it with Expo Go app to open your app.

### 4. **Troubleshooting**

#### **"Failed to connect to MQTT: mqtt.default.connect is not a function (it is undefined)"**
- ✅ **This is fixed!** We've updated the MQTT library import for React Native compatibility
- ✅ Clear Expo cache and reinstall dependencies:
  ```bash
  npm start -- --clear
  rm -rf node_modules package-lock.json
  npm install
  npm start
  ```
- ✅ Ensure Mosquitto is running with WebSocket enabled on port 9001
- ✅ Verify config.js has correct IP address for MQTT_BROKER_WS_URL

#### **"Cannot reach API" error**
- ✅ Verify backend is running (`npm run dev` in /backend)
- ✅ Check if API URL in config.js is correct (your computer's IP, not localhost)
- ✅ Ensure phone is on same WiFi network
- ✅ Firewall may be blocking port 5000 - try allowing it

#### **"MQTT Connection Error" or Mosquitto connection issues**
- ✅ **Verify Mosquitto is running:**
  ```bash
  # Windows Command Prompt
  netstat -an | findstr "1883\|9001"
  # Should show both ports LISTENING
  ```
- ✅ **Check Mosquitto WebSocket is enabled** (see MOSQUITTO_SETUP.md)
- ✅ Check MQTT_BROKER_WS_URL in config.js uses `ws://` protocol (not `mqtt://`)
- ✅ Make sure IP address in config matches your computer's actual IP
- ✅ Restart Mosquitto after any config changes

#### **"Login failed"**
- ✅ Backend must be running (`npm run dev` in /backend)
- ✅ MySQL database must be running (XAMPP Control Panel)
- ✅ Database must be imported with `database.sql`
- ✅ Try demo credentials: student1@school.com / student123

#### **No notifications appearing (but MQTT connected)**
- ✅ Check Mosquitto is running and accepting WebSocket connections
- ✅ Verify you're logged in with a valid student account
- ✅ Ensure student's section_name is set in database
- ✅ Teacher must send notification to your section/subject
- ✅ Check browser console/Expo logs for MQTT message events

### 5. **Testing with Demo Account**

**Email:** student1@school.com
**Password:** student123

After logging in, you should see:
- Your name and role
- List of your subjects
- Notification history
- Live MQTT notifications when teachers send them

### 6. **Common Network Setups**

| Setup | API_URL | MQTT_BROKER_WS_URL |
|-------|---------|-------------------|
| Physical Device on WiFi | http://192.168.x.x:5000/api | ws://192.168.x.x:9001 |
| Android Emulator | http://10.0.2.2:5000/api | ws://10.0.2.2:9001 |
| iOS Simulator | http://localhost:5000/api | ws://localhost:9001 |
| Local Dev Machine | http://localhost:5000/api | ws://localhost:9001 |

### 7. **Debug Tips**

If you're still having issues:

1. **Test backend connectivity:**
   ```bash
   # From your computer terminal
   curl http://localhost:5000/api/health
   ```
   Should return: `{"status":"ok","mqttConnected":true}`

2. **Check Mosquitto status:**
   ```bash
   # Windows - Check if ports are listening
   netstat -an | findstr "1883\|9001"
   
   # Should show:
   # TCP    0.0.0.0:1883       LISTENING
   # TCP    0.0.0.0:9001       LISTENING
   ```

3. **Check logs in Expo Go:**
   - Press `Ctrl+J` (Windows) or `Cmd+D` (Mac) in Expo Go app to open debugger
   - Look for MQTT connection messages like "MQTT Connected successfully"
   - Look for API errors in the console
   - Log entries show current connection status

4. **Enable verbose logging:**
   - Check browser console if running on web
   - Check terminal output where you ran `npm start`
   - Look for any red error messages

5. **Network Issues:**
   - Try connecting to a mobile hotspot instead of WiFi
   - Disable VPN if connected
   - Restart Expo Go app
   - Clear app cache and reinstall
   - Restart all services (backend, Mosquitto)

### 8. **Port Requirements**

Ensure these ports are available:
- **5000** - Backend API
- **9001** - Mosquitto WebSocket (port 9001 MUST have WebSocket enabled)
- **1883** - Mosquitto MQTT (for broker internal communication)
- **3306** - MySQL Database

If ports are in use, you can change them in the `.env` files and config.js. After changing, restart all services.

### 9. **Mosquitto Configuration Reminder**

Your `mosquitto.conf` must have BOTH listeners:
```conf
listener 1883
protocol mqtt

listener 9001
protocol websockets
```

After adding or modifying this config:
1. Save the file
2. Restart Mosquitto
3. Verify both ports are listening (use netstat command above)

For full Mosquitto setup instructions, see **MOSQUITTO_SETUP.md** in the project root.

### 10. **Production Deployment**

For production use:
- Use a production API endpoint (not localhost)
- Enable HTTPS/WSS (secure WebSocket)
- Use proper environment variables
- Deploy backend to a cloud service (AWS, Heroku, etc.)
- Update DNS if using domain names
- Configure firewall properly for remote access

## Need More Help?

- **For MQTT setup**: See **MOSQUITTO_SETUP.md** in project root
- **For general setup**: Check **SETUP_AND_RUN_GUIDE.doc**
- **Backend logs**: Run `npm run dev` and check output for connection issues
- **Database status**: Backend logs show MySQL connection status
- **MQTT debugging**: Check Mosquitto console output for connection/subscription logs
