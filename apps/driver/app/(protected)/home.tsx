import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, Switch, TouchableOpacity, ActivityIndicator, Alert } from 'react-native';
import { useAuth } from '../../lib/auth';
import { useRouter } from 'expo-router';
import { List, User as UserIcon, Phone } from 'lucide-react-native';
import { apiClient } from '../../lib/api';

export default function Dashboard() {
    const { driver } = useAuth();
    const [isOnline, setIsOnline] = useState(false);
    const [syncing, setSyncing] = useState(false);
    const [loading, setLoading] = useState(true);
    const router = useRouter();

    useEffect(() => {
        async function fetchStatus() {
            try {
                const response = await apiClient.get('/api/driver/status');
                setIsOnline(response.data.is_active);
            } catch (error) {
                console.error('Failed to fetch driver status:', error);
                // Fallback to active by default
                if (driver) {
                    setIsOnline(true);
                }
            } finally {
                setLoading(false);
            }
        }

        fetchStatus();
    }, [driver]);

    const toggleSwitch = async (newValue: boolean) => {
        setSyncing(true);
        try {
            await apiClient.patch('/api/driver/status', {
                is_active: newValue,
            });
            setIsOnline(newValue);
        } catch (error) {
            console.error('Failed to update status:', error);
            Alert.alert('Status Error', 'Could not sync availability status with server.');
        } finally {
            setSyncing(false);
        }
    };

    if (loading) {
        return (
            <View style={styles.center}>
                <ActivityIndicator size="large" color="#007AFF" />
                <Text style={styles.loadingText}>Synchronizing profile...</Text>
            </View>
        );
    }

    return (
        <View style={styles.container}>
            <View style={styles.header}>
                <Text style={styles.greeting}>Hello, {driver?.name || 'Driver'}!</Text>
                <View style={styles.profileRow}>
                    <Phone size={14} color="#666" style={{ marginRight: 6 }} />
                    <Text style={styles.subtext}>{driver?.phone_number || 'No phone registered'}</Text>
                </View>
            </View>

            <View style={[styles.card, { marginTop: 20 }]}>
                <View style={styles.statusRow}>
                    <Text style={styles.cardTitle}>Shift Availability</Text>
                    {syncing ? (
                        <ActivityIndicator size="small" color="#007AFF" />
                    ) : (
                        <View style={[styles.badge, { backgroundColor: isOnline ? '#34C759' : '#888' }]}>
                            <Text style={styles.badgeText}>{isOnline ? 'ONLINE' : 'OFFLINE'}</Text>
                        </View>
                    )}
                </View>
                
                <Text style={styles.description}>
                    {isOnline
                        ? "You are marked as available and will be auto-assigned new delivery orders."
                        : "You are currently off-duty. Turn on availability to receive orders."}
                </Text>
                
                <Switch
                    trackColor={{ false: "#767577", true: "#34C759" }}
                    thumbColor={isOnline ? "#fff" : "#f4f3f4"}
                    onValueChange={toggleSwitch}
                    value={isOnline}
                    disabled={syncing}
                    style={{ marginTop: 10, alignSelf: 'flex-start' }}
                />
            </View>

            <TouchableOpacity style={styles.actionCard} onPress={() => router.push('/(protected)/orders/')}>
                <View style={styles.iconCircle}>
                    <List size={24} color="#007AFF" />
                </View>
                <View style={{ flex: 1 }}>
                    <Text style={styles.cardTitle}>View Active Orders</Text>
                    <Text style={styles.description}>Check and manage your assigned deliveries</Text>
                </View>
            </TouchableOpacity>
        </View>
    );
}

const styles = StyleSheet.create({
    container: {
        flex: 1,
        padding: 20,
        backgroundColor: '#f5f5f5',
    },
    center: {
        flex: 1,
        justifyContent: 'center',
        alignItems: 'center',
        backgroundColor: '#f5f5f5',
    },
    loadingText: {
        marginTop: 10,
        color: '#666',
        fontSize: 14,
    },
    header: {
        marginBottom: 10,
        backgroundColor: 'white',
        padding: 20,
        borderRadius: 16,
        borderWidth: 1,
        borderColor: '#e3e3e3',
    },
    greeting: {
        fontSize: 24,
        fontWeight: 'bold',
        color: '#333',
    },
    profileRow: {
        flexDirection: 'row',
        alignItems: 'center',
        marginTop: 6,
    },
    subtext: {
        fontSize: 14,
        color: '#666',
    },
    card: {
        backgroundColor: 'white',
        borderRadius: 16,
        padding: 20,
        marginBottom: 16,
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.05,
        shadowRadius: 8,
        elevation: 2,
        borderWidth: 1,
        borderColor: '#e3e3e3',
    },
    statusRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginBottom: 8,
    },
    cardTitle: {
        fontSize: 18,
        fontWeight: 'bold',
        color: '#333',
    },
    description: {
        fontSize: 14,
        color: '#666',
        marginBottom: 5,
    },
    badge: {
        paddingHorizontal: 12,
        paddingVertical: 4,
        borderRadius: 12,
    },
    badgeText: {
        color: 'white',
        fontSize: 12,
        fontWeight: 'bold',
    },
    actionCard: {
        backgroundColor: 'white',
        borderRadius: 16,
        padding: 20,
        flexDirection: 'row',
        alignItems: 'center',
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.05,
        shadowRadius: 8,
        elevation: 2,
        borderWidth: 1,
        borderColor: '#e3e3e3',
        gap: 16,
    },
    iconCircle: {
        width: 50,
        height: 50,
        borderRadius: 25,
        backgroundColor: '#eff6ff', // Light blue
        justifyContent: 'center',
        alignItems: 'center',
    },
});
