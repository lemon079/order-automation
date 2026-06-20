import React, { useEffect, useState } from 'react';
import { View, Text, FlatList, StyleSheet, TouchableOpacity, RefreshControl, ActivityIndicator } from 'react-native';
import { apiClient } from '../../../lib/api';
import { useRouter } from 'expo-router';

interface SimpleOrder {
    id: string;
    order_number: number;
    customer_name: string;
    pickup_address: string;
    dropoff_address: string;
    status: string;
    created_at: string;
}

export default function OrdersList() {
    const [orders, setOrders] = useState<SimpleOrder[]>([]);
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const router = useRouter();

    async function fetchOrders() {
        try {
            const response = await apiClient.get('/api/driver/orders');
            setOrders(response.data.orders || []);
        } catch (error) {
            console.error('Error fetching orders:', error);
        } finally {
            setLoading(false);
            setRefreshing(false);
        }
    }

    useEffect(() => {
        fetchOrders();
    }, []);

    const onRefresh = () => {
        setRefreshing(true);
        fetchOrders();
    };

    const renderItem = ({ item }: { item: SimpleOrder }) => (
        <TouchableOpacity
            style={styles.card}
            onPress={() => router.push(`/(protected)/orders/${item.id}`)}
        >
            <View style={styles.header}>
                <Text style={styles.orderNumber}>Order #{item.order_number}</Text>
                <View style={[styles.statusBadge, getStatusStyle(item.status)]}>
                    <Text style={styles.statusText}>{item.status.replace('_', ' ')}</Text>
                </View>
            </View>
            
            <Text style={styles.customer}>{item.customer_name}</Text>
            
            <View style={styles.locationContainer}>
                <Text style={styles.label}>Pickup</Text>
                <Text style={styles.address} numberOfLines={1}>{item.pickup_address}</Text>
            </View>
            
            <View style={styles.locationContainer}>
                <Text style={styles.label}>Delivery Destination</Text>
                <Text style={styles.address} numberOfLines={1}>{item.dropoff_address}</Text>
            </View>
        </TouchableOpacity>
    );

    const getStatusStyle = (status: string) => {
        switch (status) {
            case 'assigned':
                return { backgroundColor: '#e0f2fe', color: '#0369a1' };
            case 'in_transit':
                return { backgroundColor: '#e0e7ff', color: '#4338ca' };
            default:
                return { backgroundColor: '#f3f4f6', color: '#374151' };
        }
    };

    const getStatusTextParsed = (status: string) => {
        return status.toUpperCase().replace('_', ' ');
    };

    if (loading && !refreshing) {
        return (
            <View style={styles.center}>
                <ActivityIndicator size="large" color="#007AFF" />
                <Text style={styles.loadingText}>Loading assigned deliveries...</Text>
            </View>
        );
    }

    return (
        <View style={styles.container}>
            <FlatList
                data={orders}
                renderItem={renderItem}
                keyExtractor={(item) => item.id}
                contentContainerStyle={styles.list}
                refreshControl={
                    <RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={["#007AFF"]} />
                }
                ListEmptyComponent={
                    <View style={styles.emptyContainer}>
                        <Text style={styles.emptyTitle}>All caught up!</Text>
                        <Text style={styles.emptyText}>No active orders assigned to you at the moment.</Text>
                    </View>
                }
            />
        </View>
    );
}

const styles = StyleSheet.create({
    container: {
        flex: 1,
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
    list: {
        padding: 16,
    },
    card: {
        backgroundColor: 'white',
        borderRadius: 14,
        padding: 16,
        marginBottom: 12,
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 1 },
        shadowOpacity: 0.05,
        shadowRadius: 3,
        elevation: 2,
        borderWidth: 1,
        borderColor: '#e5e5e5',
    },
    header: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginBottom: 10,
        borderBottomWidth: 1,
        borderBottomColor: '#f3f4f6',
        paddingBottom: 8,
    },
    orderNumber: {
        fontSize: 16,
        fontWeight: 'bold',
        color: '#1a1a1a',
    },
    statusBadge: {
        paddingHorizontal: 8,
        paddingVertical: 3,
        borderRadius: 6,
    },
    statusText: {
        fontSize: 11,
        fontWeight: '600',
        textTransform: 'uppercase',
    },
    customer: {
        fontSize: 16,
        fontWeight: '600',
        color: '#333',
        marginBottom: 12,
    },
    locationContainer: {
        marginBottom: 8,
    },
    label: {
        fontSize: 11,
        color: '#888',
        fontWeight: '600',
        textTransform: 'uppercase',
        marginBottom: 2,
    },
    address: {
        fontSize: 14,
        color: '#444',
    },
    emptyContainer: {
        alignItems: 'center',
        justifyContent: 'center',
        paddingVertical: 80,
        paddingHorizontal: 20,
    },
    emptyTitle: {
        fontSize: 18,
        fontWeight: 'bold',
        color: '#333',
        marginBottom: 6,
    },
    emptyText: {
        textAlign: 'center',
        color: '#666',
        fontSize: 14,
    },
});
