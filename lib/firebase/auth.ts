import {
    signInWithPhoneNumber,
    RecaptchaVerifier,
    ConfirmationResult,
    signOut as firebaseSignOut,
    UserCredential,
} from 'firebase/auth';
import { auth } from './config';

// Initialize reCAPTCHA verifier
export const initializeRecaptcha = (containerId: string): RecaptchaVerifier => {
    return new RecaptchaVerifier(auth, containerId, {
        size: 'invisible',
        callback: () => {
            // reCAPTCHA solved
        },
        'expired-callback': () => {
            // Response expired
            console.error('reCAPTCHA expired');
        },
    });
};

// Send OTP to phone number
export const sendOTP = async (
    phoneNumber: string,
    recaptchaVerifier: RecaptchaVerifier
): Promise<ConfirmationResult> => {
    try {
        const confirmationResult = await signInWithPhoneNumber(
            auth,
            phoneNumber,
            recaptchaVerifier
        );
        return confirmationResult;
    } catch (error: any) {
        console.error('Error sending OTP:', error);
        throw new Error(error.message || 'Failed to send OTP');
    }
};

// Verify OTP code
export const verifyOTP = async (
    confirmationResult: ConfirmationResult,
    code: string
): Promise<UserCredential> => {
    try {
        const result = await confirmationResult.confirm(code);
        return result;
    } catch (error: any) {
        console.error('Error verifying OTP:', error);
        throw new Error(error.message || 'Invalid OTP code');
    }
};

// Sign out user
export const signOut = async (): Promise<void> => {
    try {
        await firebaseSignOut(auth);
    } catch (error: any) {
        console.error('Error signing out:', error);
        throw new Error(error.message || 'Failed to sign out');
    }
};

// Get current user
export const getCurrentUser = () => {
    return auth.currentUser;
};
