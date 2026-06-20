import React, { useEffect, useState } from 'react';
import { View, Text, ScrollView, StyleSheet, TouchableOpacity, Alert, ActivityIndicator, Linking } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { apiClient } from '../../../lib/api';
import { Navigation, Phone, MapPin, Clipboard } from 'lucide-react-native';

interface OrderDetail {
    id: string;
    order_number: number;
    customer_name: string;
    customer_phone: string;
    pickup_address: string;
    dropoff_address: string;
    status: string;
    created_at: string;
    special_instructions?: string;
    items: { name: string; quantity: number }[];
}

export default function OrderDetails() {
    const { id } = useLocalSearchParams();
    const [order, setOrder] = useState<OrderDetail | null>(null);
    const [loading, setLoading] = useState(true);
    const [updating, setUpdating] = useState(false);
    const router = useRouter();

    useEffect(() => {
        if (id) {
            fetchOrderDetails();
        }
    }, [id]);

    async function fetchOrderDetails() {
        try {
            setLoading(true);
            const response = await apiClient.get(`/api/driver/orders/${id}`);
            setOrder(response.data);
        } catch (error) {
            console.error('Error fetching order details:', error);
            Alert.alert('Error', 'Could not load order details');
        } finally {
            setLoading(false);
        }
    }

    async function updateStatus(newStatus: string) {
        setUpdating(true);
        try {
            const response = await apiClient.patch(`/api/driver/orders/${id}`, {
                status: newStatus,
            });
            setOrder(response.data);
            Alert.alert('Success', `Order status updated to ${newStatus.replace('_', ' ')}`);
            
            // If delivered, we can redirect back to order list
            if (newStatus === 'delivered') {
                router.replace('/(protected)/orders/');
            }
        } catch (error: any) {
            console.error('Failed to update status:', error);
            Alert.alert('Error', error?.message || 'Failed to update order status');
        } finally {
            setUpdating(false);
        }
    }

    function openInMaps(address: string) {
        if (!address) return;
        const url = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`;
        Linking.openURL(url).catch((err) => {
            console.error('Failed to open Maps:', err);
            Alert.alert('Error', 'Could not open Google Maps app.');
        });
    }

    function callCustomer(phoneNumber: string) {
        if (!phoneNumber) return;
        const cleanPhone = phoneNumber.replace(/[^\d+]/g, '');
        Linking.openURL(`tel:${cleanPhone}`).catch((err) => {
            console.error('Failed to call phone:', err);
            Alert.alert('Error', 'Could not initiate phone call.');
        });
    }

    if (loading) {
        return (
            <View style={styles.center}>
                <ActivityIndicator size="large" color="#007AFF" />
                <Text style={styles.loadingText}>Fetching order details...</Text>
            </View>
        );
    }

    if (!order) {
        return (
            <View style={styles.center}>
                <Text style={styles.errorText}>Order not found or access denied.</Text>
            </View>
        );
    }

    return (
        <ScrollView style={styles.container}>
            <View style={styles.section}>
                <View style={styles.header}>
                    <Text style={styles.title}>Order #{order.order_number}</Text>
                    <View style={[styles.statusBadge, getStatusStyle(order.status)]}>
                        <Text style={styles.statusText}>{order.status.replace('_', ' ')}</Text>
                    </View>
                </View>
                <Text style={styles.date}>Created: {new Date(order.created_at).toLocaleDateString()}</Text>
            </View>

            <View style={styles.section}>
                <Text style={styles.sectionTitle}>Customer Information</Text>
                <Text style={styles.customerName}>{order.customer_name}</Text>
                
                <TouchableOpacity style={styles.phoneButton} onPress={() => callCustomer(order.customer_phone)}>
                    <Phone size={16} color="#007AFF" style={{ marginRight: 8 }} />
                    <Text style={styles.phoneText}>{order.customer_phone}</Text>
                </TouchableOpacity>
            </View>

            <View style={styles.section}>
                <Text style={styles.sectionTitle}>Route Details</Text>
                
                {order.pickup_address && (
                    <View style={styles.locationBlock}>
                        <View style={styles.locationHeader}>
                            <Text style={styles.label}>Pickup</Text>
                            <TouchableOpacity style={styles.mapsLink} onPress={() => openInMaps(order.pickup_address)}>
                                <Navigation size={14} color="#007AFF" style={{ marginRight: 4 }} />
                                <Text style={styles.mapsLinkText}>Open in Maps</Text>
                            </TouchableOpacity>
                        </View>
                        <Text style={styles.addressText}>{order.pickup_address}</Text>
                    </View>
                )}

                {order.dropoff_address && (
                    <View style={[styles.locationBlock, { marginTop: 15, borderLeftColor: '#34C759' }]}>
                        <View style={styles.locationHeader}>
                            <Text style={styles.label}>Delivery Destination</Text>
                            <TouchableOpacity style={styles.mapsLink} onPress={() => openInMaps(order.dropoff_address)}>
                                <Navigation size={14} color="#007AFF" style={{ marginRight: 4 }} />
                                <Text style={styles.mapsLinkText}>Open in Maps</Text>
                            </TouchableOpacity>
                        </View>
                        <Text style={styles.addressText}>{order.dropoff_address}</Text>
                    </View>
                )}
            </View>

            <View style={styles.section}>
                <Text style={styles.sectionTitle}>Items List</Text>
                {order.items && Array.isArray(order.items) && order.items.length > 0 ? (
                    order.items.map((item, index) => (
                        <View key={index} style={styles.itemRow}>
                            <Text style={styles.itemText}>{item.name}</Text>
                            <Text style={styles.itemQty}>x{item.quantity}</Text>
                        </View>
                    ))
                ) : (
                    <Text style={styles.itemText}>No items listed</Text>
                )}
            </View>

            {order.special_instructions && (
                <View style={styles.section}>
                    <Text style={styles.sectionTitle}>Special Instructions</Text>
                    <Text style={styles.instructionsText}>{order.special_instructions}</Text>
                </View>
            )}

            <View style={styles.actions}>
                {updating ? (
                    <ActivityIndicator size="small" color="#007AFF" style={{ paddingVertical: 10 }} />
                ) : (
                    <>
                        {order.status === 'assigned' && (
                            <TouchableOpacity
                                style={[styles.button, styles.primaryButton]}
                                onPress={() => updateStatus('in_transit')}
                            >
                                <Text style={styles.buttonText}>Mark Picked Up (In Transit)</Text>
                            </TouchableOpacity>
                        )}
                        {order.status === 'in_transit' && (
                            <TouchableOpacity
                                style={[styles.button, styles.successButton]}
                                onPress={() => updateStatus('delivered')}
                            >
                                <Text style={styles.buttonText}>Mark Delivered (Complete)</Text>
                            </TouchableOpacity>
                        )}
                        {order.status === 'delivered' && (
                            <View style={styles.completedBanner}>
                                <Text style={styles.completedText}>✓ Delivery Completed</Text>
                            </View>
                        )}
                    </>
                )}
            </View>
        </ScrollView>
    );
}

const getStatusStyle = (status: string) => {
    switch (status) {
        case 'assigned':
            return { backgroundColor: '#e0f2fe', color: '#0369a1' };
        case 'in_transit':
            return { backgroundColor: '#e0e7ff', color: '#4338ca' };
        case 'delivered':
            return { backgroundColor: '#d1fae5', color: '#065f46' };
        default:
            return { backgroundColor: '#f3f4f6', color: '#374151' };
    }
};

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
    errorText: {
        fontSize: 16,
        color: '#ff3b30',
        fontWeight: '500',
    },
    section: {
        backgroundColor: 'white',
        padding: 16,
        marginTop: 12,
        marginHorizontal: 12,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: '#e5e5e5',
    },
    header: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginBottom: 8,
    },
    title: {
        fontSize: 20,
        fontWeight: 'bold',
        color: '#1a1a1a',
    },
    statusBadge: {
        paddingHorizontal: 10,
        paddingVertical: 4,
        borderRadius: 8,
    },
    statusText: {
        fontSize: 12,
        fontWeight: '600',
        textTransform: 'uppercase',
    },
    date: {
        color: '#666',
        fontSize: 13,
    },
    sectionTitle: {
        fontSize: 14,
        fontWeight: '700',
        marginBottom: 12,
        color: '#888',
        textTransform: 'uppercase',
        borderBottomWidth: 1,
        borderBottomColor: '#f3f4f6',
        paddingBottom: 6,
    },
    customerName: {
        fontSize: 18,
        fontWeight: '600',
        color: '#222',
        marginBottom: 8,
    },
    phoneButton: {
        flexDirection: 'row',
        alignItems: 'center',
        alignSelf: 'flex-start',
        paddingVertical: 4,
    },
    phoneText: {
        fontSize: 16,
        color: '#007AFF',
        fontWeight: '500',
    },
    locationBlock: {
        paddingLeft: 12,
        borderLeftWidth: 3,
        borderLeftColor: '#007AFF',
    },
    locationHeader: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginBottom: 4,
    },
    label: {
        fontSize: 11,
        color: '#888',
        fontWeight: '600',
        textTransform: 'uppercase',
    },
    mapsLink: {
        flexDirection: 'row',
        alignItems: 'center',
    },
    mapsLinkText: {
        fontSize: 13,
        color: '#007AFF',
        fontWeight: '600',
    },
    addressText: {
        fontSize: 15,
        color: '#333',
        lineHeight: 20,
    },
    itemRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        marginBottom: 8,
        borderBottomWidth: 1,
        borderBottomColor: '#f9f9f9',
        paddingBottom: 4,
    },
    itemText: {
        fontSize: 15,
        color: '#333',
        fontWeight: '500',
    },
    itemQty: {
        fontSize: 15,
        color: '#666',
        fontWeight: '600',
    },
    instructionsText: {
        fontSize: 15,
        color: '#444',
        lineHeight: 20,
        fontStyle: 'italic',
    },
    actions: {
        padding: 16,
        marginTop: 10,
        marginBottom: 40,
    },
    button: {
        paddingVertical: 15,
        borderRadius: 10,
        alignItems: 'center',
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.1,
        shadowRadius: 4,
        elevation: 3,
    },
    primaryButton: {
        backgroundColor: '#007AFF',
    },
    successButton: {
        backgroundColor: '#34C759',
    },
    buttonText: {
        color: 'white',
        fontSize: 16,
        fontWeight: 'bold',
    },
    completedBanner: {
        backgroundColor: '#d1fae5',
        paddingVertical: 15,
        borderRadius: 10,
        alignItems: 'center',
        borderWidth: 1,
        borderColor: '#a7f3d0',
    },
    completedText: {
        color: '#065f46',
        fontSize: 16,
        fontWeight: 'bold',
    },
});
