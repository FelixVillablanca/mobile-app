import React, { useEffect, useMemo, useState, useRef } from 'react';
import { Alert, Button, FlatList, SafeAreaView, StyleSheet, Text, TextInput, View, ActivityIndicator, ScrollView } from 'react-native';
import axios from 'axios';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import mqtt from 'mqtt';
import { API_URL, MQTT_BROKER_URL } from './src/config';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

// Configure axios timeout for better error handling
axios.defaults.timeout = 10000;

export default function App() {
  const [token, setToken] = useState('');
  const [user, setUser] = useState(null);
  const [email, setEmail] = useState('student1@school.com');
  const [password, setPassword] = useState('student123');
  const [notifications, setNotifications] = useState([]);
  const [subjects, setSubjects] = useState([]);
  const [live, setLive] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [mqttClient, setMqttClient] = useState(null);
  const pollIntervalRef = useRef(null);

  const headers = useMemo(() => ({ Authorization: `Bearer ${token}` }), [token]);

  useEffect(() => {
    (async () => {
      try {
        const savedToken = await AsyncStorage.getItem('token');
        const savedUser = await AsyncStorage.getItem('user');
        if (savedToken && savedUser) {
          setToken(savedToken);
          setUser(JSON.parse(savedUser));
        }
      } catch (err) {
        console.error('Failed to load saved session:', err);
      }
    })();
  }, []);

  useEffect(() => {
    if (token && user) {
      loadData();
      registerForPushNotificationsAsync();
    }
  }, [token, user]);

  // Setup polling for real-time updates
  useEffect(() => {
    if (token && user) {
      // Poll for new notifications every 5 seconds
      pollIntervalRef.current = setInterval(() => {
        pollForUpdates();
      }, 5000);

      console.log('Polling for updates started (every 5 seconds)');
    }

    return () => {
      if (pollIntervalRef.current) {
        clearInterval(pollIntervalRef.current);
        console.log('Polling stopped');
      }
    };
  }, [token, user]);

  const registerForPushNotificationsAsync = async () => {
    if (!Device.isDevice) {
      console.log('Not a physical device, skipping push notifications');
      return;
    }
    try {
      const { status: existingStatus } = await Notifications.getPermissionsAsync();
      let finalStatus = existingStatus;
      if (existingStatus !== 'granted') {
        const { status } = await Notifications.requestPermissionsAsync();
        finalStatus = status;
      }
      if (finalStatus !== 'granted') {
        console.log('Notification permission not granted');
        return;
      }
      const tokenData = await Notifications.getExpoPushTokenAsync();
      if (tokenData?.data) {
        await axios.post(`${API_URL}/student/fcm-token`, { fcm_token: tokenData.data }, { headers });
        console.log('FCM token registered:', tokenData.data);
      }
    } catch (err) {
      // Silently fail on Expo Go (push notifications not supported)
      console.warn('Push notifications unavailable (Expo Go limitation):', err.message);
    }
  };

  const login = async () => {
    if (!email || !password) {
      setError('Please enter email and password');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const { data } = await axios.post(`${API_URL}/auth/login`, { email, password });
      if (data.user.role !== 'student') {
        Alert.alert('Error', 'Only student accounts are allowed');
        setLoading(false);
        return;
      }
      await AsyncStorage.setItem('token', data.token);
      await AsyncStorage.setItem('user', JSON.stringify(data.user));
      setToken(data.token);
      setUser(data.user);
      setError('');
    } catch (error) {
      const errorMsg = error.response?.data?.message || error.message || 'Login failed';
      setError(errorMsg);
      Alert.alert('Login failed', errorMsg);
      console.error('Login error:', error);
    } finally {
      setLoading(false);
    }
  };

  const loadData = async () => {
    setLoading(true);
    setError('');
    try {
      const [subRes, notRes] = await Promise.all([
        axios.get(`${API_URL}/student/subjects`, { headers }),
        axios.get(`${API_URL}/student/notifications`, { headers }),
      ]);
      setSubjects(subRes.data || []);
      setNotifications(notRes.data || []);
      await connectMqtt(subRes.data || []);
    } catch (error) {
      const errorMsg = error.message || 'Failed to load data';
      setError(errorMsg);
      console.error('Load data error:', error);
      Alert.alert('Error', errorMsg);
    } finally {
      setLoading(false);
    }
  };

    const connectMqtt = async (subj) => {
      if (!user?.section_name || !subj.length) {
        console.log('Cannot connect to MQTT: missing section or subjects');
        return;
      }
      
      try {
        // Close existing connection if any
        if (mqttClient) {
          mqttClient.end(true, () => {
            console.log('MQTT client closed');
          });
        }

        console.log('Connecting to MQTT at:', MQTT_BROKER_URL);
        
        // Use mqtt.connect() with proper configuration
        const client = mqtt.connect(MQTT_BROKER_URL, {
          reconnectPeriod: 1000,
          connectTimeout: 10000,
          clean: true,
          clientId: `expo-student-${Date.now()}`,
        });

        client.on('connect', () => {
          console.log('MQTT Connected successfully');
          setError('');
          subj.forEach((s) => {
            const topic = `school/${user.section_name}/${s.subject_name}`;
            client.subscribe(topic, (err) => {
              if (err) {
                console.error('Failed to subscribe to topic:', topic, err);
              } else {
                console.log('Subscribed to:', topic);
              }
            });
          });
        });

        client.on('message', (_topic, payload) => {
          try {
            const data = JSON.parse(payload.toString());
            console.log('Message received from MQTT:', data);
            setLive((prev) => [data, ...prev].slice(0, 50)); // Keep last 50 messages
          } catch (err) {
            console.error('Failed to parse MQTT message:', err);
          }
        });

        client.on('error', (err) => {
          console.error('MQTT error:', err);
          setError(`MQTT Error: ${err.message || 'Connection failed'}`);
        });

        client.on('offline', () => {
          console.log('MQTT Offline');
        });

        client.on('disconnect', () => {
          console.log('MQTT Disconnected');
        });

        setMqttClient(client);
      } catch (err) {
        console.error('MQTT connection error:', err);
        setError(`Failed to connect to MQTT: ${err.message}`);
        Alert.alert('MQTT Connection Error', err.message);
      }
    };

   // Poll for updates function
   const pollForUpdates = async () => {
     if (token && user) {
       try {
         const [subRes, notRes] = await Promise.all([
           axios.get(`${API_URL}/student/subjects`, { headers }),
           axios.get(`${API_URL}/student/notifications`, { headers }),
         ]);
         setSubjects(subRes.data || []);
         setNotifications(notRes.data || []);
         // Reconnect MQTT with updated subjects
         await connectMqtt(subRes.data || []);
       } catch (error) {
         console.error('Poll for updates error:', error);
         // Don't set error state here to avoid spamming alerts during polling
       }
     }
   };

   const markRead = async (id) => {
     try {
       await axios.post(`${API_URL}/student/notifications/${id}/read`, {}, { headers });
       loadData();
     } catch (error) {
       console.error('Error marking notification as read:', error);
       Alert.alert('Error', 'Failed to mark notification as read');
     }
   };

   const logout = async () => {
     try {
       // Properly close MQTT connection
       if (mqttClient) {
         mqttClient.end(true, () => {
           console.log('MQTT client closed on logout');
         });
         setMqttClient(null);
       }
       
       await AsyncStorage.multiRemove(['token', 'user']);
       setToken('');
       setUser(null);
       setNotifications([]);
       setSubjects([]);
       setLive([]);
       setError('');
     } catch (err) {
       console.error('Logout error:', err);
     }
   };

  if (!token) {
    return (
      <SafeAreaView style={styles.container}>
        <ScrollView contentContainerStyle={styles.loginContent}>
          <Text style={styles.title}>📚 Student Notification App</Text>
          <Text style={styles.subtitle}>Sign In to Your Account</Text>

          {error ? <View style={styles.errorBox}><Text style={styles.errorText}>{error}</Text></View> : null}

          <TextInput
            style={styles.input}
            placeholder="Email Address"
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            editable={!loading}
            placeholderTextColor="#999"
          />
          <TextInput
            style={styles.input}
            placeholder="Password"
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            editable={!loading}
            placeholderTextColor="#999"
          />
          
          <Button title={loading ? 'Logging in...' : 'Login'} onPress={login} disabled={loading} />

          <View style={styles.demoBox}>
            <Text style={styles.demoTitle}>Demo Credentials:</Text>
            <Text style={styles.demoText}>Email: student1@school.com</Text>
            <Text style={styles.demoText}>Password: student123</Text>
          </View>

          {loading && <ActivityIndicator size="large" color="#3b82f6" style={styles.loader} />}
        </ScrollView>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView>
        <View style={styles.header}>
          <Text style={styles.title}>Hello, {user?.name}! 👋</Text>
          <Text style={styles.subtitle}>{user?.role} Account</Text>
        </View>

        {error ? <View style={styles.errorBox}><Text style={styles.errorText}>⚠️ {error}</Text></View> : null}

        <View style={styles.buttonGroup}>
          <Button title={loading ? 'Loading...' : 'Refresh'} onPress={loadData} disabled={loading} />
          <View style={{ width: 8 }} />
          <Button title="Logout" color="#ef4444" onPress={logout} />
        </View>

        {loading && <ActivityIndicator size="large" color="#3b82f6" style={styles.loader} />}

        {live.length > 0 && (
          <View>
            <Text style={styles.section}>🔔 Live MQTT Notifications</Text>
            <FlatList
              scrollEnabled={false}
              data={live}
              keyExtractor={(item, idx) => `${item.id}-${idx}`}
              renderItem={({ item }) => (
                <View style={styles.liveItem}>
                  <Text style={styles.liveTitle}>{item.title}</Text>
                  <Text>{item.message}</Text>
                </View>
              )}
            />
          </View>
        )}

        <Text style={styles.section}>📬 Notification History ({notifications.length})</Text>
        {notifications.length > 0 ? (
          <FlatList
            scrollEnabled={false}
            data={notifications}
            keyExtractor={(item) => String(item.id)}
            renderItem={({ item }) => (
              <View style={[styles.card, item.is_read && styles.cardRead]}>
                <Text style={styles.cardTitle}>{item.title}</Text>
                <View style={styles.cardMeta}>
                  <Text style={styles.priority}>[{item.priority}]</Text>
                  <Text style={styles.cardSubject}>{item.section_name} / {item.subject_name}</Text>
                </View>
                <Text style={styles.cardMessage}>{item.message}</Text>
                <Button 
                  title={item.is_read ? '✓ Read' : 'Mark as Read'} 
                  disabled={!!item.is_read}
                  onPress={() => markRead(item.id)} 
                />
              </View>
            )}
          />
        ) : (
          <Text style={styles.emptyText}>No notifications yet</Text>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#f5f7fa' },
  loginContent: { padding: 16, justifyContent: 'center', minHeight: '100%' },
  header: { padding: 16, backgroundColor: '#fff', borderBottomWidth: 1, borderBottomColor: '#e5e7eb', marginBottom: 16 },
  title: { fontSize: 24, fontWeight: '700', color: '#1f2937', marginBottom: 4 },
  subtitle: { fontSize: 14, color: '#6b7280' },
  input: { borderWidth: 1, borderColor: '#cbd5e1', borderRadius: 8, padding: 12, marginBottom: 12, backgroundColor: '#fff', fontSize: 16 },
  section: { marginTop: 20, marginHorizontal: 16, fontSize: 16, fontWeight: '600', color: '#1f2937' },
  item: { marginVertical: 3, paddingHorizontal: 16 },
  liveItem: { backgroundColor: '#fff', padding: 12, marginHorizontal: 16, marginVertical: 6, borderRadius: 8, borderLeftWidth: 4, borderLeftColor: '#10b981' },
  liveTitle: { fontWeight: '600', marginBottom: 4, color: '#1f2937' },
  card: { backgroundColor: '#fff', borderWidth: 1, borderColor: '#e2e8f0', borderRadius: 8, padding: 12, marginHorizontal: 16, marginVertical: 8 },
  cardRead: { opacity: 0.6 },
  cardTitle: { fontWeight: '700', fontSize: 15, marginBottom: 6, color: '#1f2937' },
  cardMeta: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 },
  priority: { fontWeight: '600', color: '#3b82f6', fontSize: 12 },
  cardSubject: { fontSize: 12, color: '#6b7280' },
  cardMessage: { marginBottom: 12, color: '#4b5563', lineHeight: 20 },
  demoBox: { backgroundColor: '#dbeafe', borderRadius: 8, padding: 12, marginTop: 16, borderLeftWidth: 4, borderLeftColor: '#3b82f6' },
  demoTitle: { fontWeight: '600', marginBottom: 4, color: '#0c4a6e' },
  demoText: { fontSize: 12, color: '#0c4a6e', fontFamily: 'monospace', marginBottom: 2 },
  errorBox: { backgroundColor: '#fee2e2', borderRadius: 8, padding: 12, marginHorizontal: 16, marginBottom: 12, borderLeftWidth: 4, borderLeftColor: '#ef4444' },
  errorText: { color: '#991b1b', fontWeight: '500' },
  buttonGroup: { flexDirection: 'row', paddingHorizontal: 16, marginBottom: 16 },
  loader: { marginVertical: 20 },
  emptyText: { textAlign: 'center', color: '#6b7280', marginVertical: 20, fontStyle: 'italic' },
});
