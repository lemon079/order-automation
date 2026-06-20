import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { useAuth } from '../../lib/auth';
import { Phone, User } from 'lucide-react-native';

export default function Profile() {
    const { driver, signOut } = useAuth();

    return (
        <View style={styles.container}>
            <View style={styles.header}>
                <View style={styles.avatar}>
                    <Text style={styles.avatarText}>
                        {driver?.name?.[0]?.toUpperCase() || 'D'}
                    </Text>
                </View>
                <Text style={styles.name}>{driver?.name || 'Delivery Driver'}</Text>
                
                <View style={styles.phoneRow}>
                    <Phone size={14} color="#666" style={{ marginRight: 6 }} />
                    <Text style={styles.phoneText}>{driver?.phone_number || 'No phone registered'}</Text>
                </View>
            </View>

            <View style={styles.section}>
                <View style={styles.infoRow}>
                    <Text style={styles.infoLabel}>WhatsApp</Text>
                    <Text style={styles.infoValue}>{driver?.whatsapp_number || 'N/A'}</Text>
                </View>
                <View style={styles.infoRow}>
                    <Text style={styles.infoLabel}>Driver ID</Text>
                    <Text style={styles.infoValue} numberOfLines={1}>{driver?.id || 'N/A'}</Text>
                </View>
            </View>

            <TouchableOpacity style={styles.signOutButton} onPress={() => signOut()}>
                <Text style={styles.signOutText}>Sign Out</Text>
            </TouchableOpacity>
        </View>
    );
}

const styles = StyleSheet.create({
    container: {
        flex: 1,
        backgroundColor: '#f5f5f5',
    },
    header: {
        backgroundColor: 'white',
        padding: 30,
        alignItems: 'center',
        borderBottomWidth: 1,
        borderBottomColor: '#e5e5e5',
    },
    avatar: {
        width: 80,
        height: 80,
        borderRadius: 40,
        backgroundColor: '#007AFF',
        justifyContent: 'center',
        alignItems: 'center',
        marginBottom: 16,
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 1 },
        shadowOpacity: 0.1,
        shadowRadius: 2,
        elevation: 2,
    },
    avatarText: {
        color: 'white',
        fontSize: 32,
        fontWeight: 'bold',
    },
    name: {
        fontSize: 20,
        fontWeight: 'bold',
        color: '#1a1a1a',
    },
    phoneRow: {
        flexDirection: 'row',
        alignItems: 'center',
        marginTop: 6,
    },
    phoneText: {
        fontSize: 14,
        color: '#666',
    },
    section: {
        marginTop: 20,
        backgroundColor: 'white',
        paddingHorizontal: 16,
        borderTopWidth: 1,
        borderBottomWidth: 1,
        borderColor: '#e5e5e5',
    },
    infoRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        paddingVertical: 15,
        borderBottomWidth: 1,
        borderBottomColor: '#f3f4f6',
    },
    infoLabel: {
        fontSize: 15,
        color: '#666',
        fontWeight: '500',
    },
    infoValue: {
        fontSize: 15,
        color: '#333',
        fontWeight: '600',
        maxWidth: '70%',
    },
    signOutButton: {
        margin: 20,
        backgroundColor: '#ff3b30',
        padding: 16,
        borderRadius: 10,
        alignItems: 'center',
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 1 },
        shadowOpacity: 0.1,
        shadowRadius: 2,
        elevation: 2,
    },
    signOutText: {
        color: 'white',
        fontSize: 16,
        fontWeight: 'bold',
    },
});
