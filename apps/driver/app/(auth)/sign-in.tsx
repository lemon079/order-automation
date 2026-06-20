import React, { useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, StyleSheet, Alert, ActivityIndicator } from 'react-native';
import { useAuth } from '../../lib/auth';
import { Stack } from 'expo-router';

export default function SignIn() {
    const [phoneNumber, setPhoneNumber] = useState('');
    const [pin, setPin] = useState('');
    const [loading, setLoading] = useState(false);
    const { signIn } = useAuth();

    async function handleSignIn() {
        if (!phoneNumber.trim()) {
            Alert.alert('Validation Error', 'Please enter your phone number.');
            return;
        }

        if (pin.length !== 4) {
            Alert.alert('Validation Error', 'PIN must be exactly 4 digits.');
            return;
        }

        setLoading(true);
        const result = await signIn(phoneNumber.trim(), pin);
        setLoading(false);

        if (!result.success) {
            Alert.alert('Login Failed', result.error || 'Invalid credentials.');
        }
    }

    return (
        <View style={styles.container}>
            <Stack.Screen options={{ title: 'Driver Portal' }} />
            <View style={styles.form}>
                <Text style={styles.title}>Driver Sign In</Text>
                <Text style={styles.subtitle}>Enter your phone number and 4-digit PIN to access your assignments.</Text>
                
                <TextInput
                    style={styles.input}
                    onChangeText={setPhoneNumber}
                    value={phoneNumber}
                    placeholder="Phone Number (e.g. +15551234567)"
                    keyboardType="phone-pad"
                    autoCapitalize="none"
                    autoCorrect={false}
                />
                
                <TextInput
                    style={styles.input}
                    onChangeText={setPin}
                    value={pin}
                    secureTextEntry={true}
                    placeholder="4-Digit PIN"
                    keyboardType="numeric"
                    maxLength={4}
                    autoCapitalize="none"
                />
                
                <TouchableOpacity
                    style={[styles.button, (loading || !phoneNumber || pin.length !== 4) && styles.buttonDisabled]}
                    onPress={handleSignIn}
                    disabled={loading || !phoneNumber || pin.length !== 4}
                >
                    {loading ? (
                        <ActivityIndicator color="#fff" />
                    ) : (
                        <Text style={styles.buttonText}>Sign In</Text>
                    )}
                </TouchableOpacity>
            </View>
        </View>
    );
}

const styles = StyleSheet.create({
    container: {
        flex: 1,
        padding: 20,
        justifyContent: 'center',
        backgroundColor: '#fff',
    },
    form: {
        gap: 15,
    },
    title: {
        fontSize: 28,
        fontWeight: 'bold',
        textAlign: 'center',
        color: '#1a1a1a',
    },
    subtitle: {
        fontSize: 14,
        color: '#666',
        textAlign: 'center',
        marginBottom: 20,
        paddingHorizontal: 10,
    },
    input: {
        height: 50,
        borderWidth: 1,
        borderColor: '#ddd',
        borderRadius: 8,
        paddingHorizontal: 15,
        fontSize: 16,
        backgroundColor: '#f9f9f9',
    },
    button: {
        backgroundColor: '#007AFF',
        height: 50,
        borderRadius: 8,
        justifyContent: 'center',
        alignItems: 'center',
        marginTop: 10,
    },
    buttonDisabled: {
        backgroundColor: '#a4d1ff',
    },
    buttonText: {
        color: '#fff',
        fontSize: 16,
        fontWeight: '600',
    },
});
