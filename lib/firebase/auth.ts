import {
    signInWithPhoneNumber,
    RecaptchaVerifier,
    ConfirmationResult,
    signOut as firebaseSignOut,
    UserCredential,
} from 'firebase/auth';
import { auth } from './config';

// Ensure auth is available
if (typeof window !== 'undefined' && !auth) {
    throw new Error('Firebase Auth is not initialized. Please check your Firebase configuration.');
}

// Initialize reCAPTCHA verifier
export const initializeRecaptcha = (containerId: string): RecaptchaVerifier => {
    if (typeof window === 'undefined' || !auth) {
        throw new Error('Firebase Auth is not available. This function must be called in the browser.');
    }

    // Check if container exists
    const container = document.getElementById(containerId);
    if (!container) {
        throw new Error(`reCAPTCHA container with id "${containerId}" not found`);
    }

    // Clear any existing reCAPTCHA in the container
    container.innerHTML = '';

    const verifier = new RecaptchaVerifier(auth, containerId, {
        size: 'invisible',
        callback: () => {
            // reCAPTCHA solved
            console.log('reCAPTCHA verified');
        },
        'expired-callback': () => {
            // Response expired
            console.error('reCAPTCHA expired');
        },
        'error-callback': (error: any) => {
            console.error('reCAPTCHA error:', error);
        },
    });

    // Render the invisible reCAPTCHA
    verifier.render().catch((error) => {
        console.error('Error rendering reCAPTCHA:', error);
        throw error;
    });

    return verifier;
};

// Send OTP to phone number
export const sendOTP = async (
    phoneNumber: string,
    recaptchaVerifier: RecaptchaVerifier
): Promise<ConfirmationResult> => {
    if (!auth) {
        throw new Error('Firebase Auth is not initialized');
    }

    try {
        const confirmationResult = await signInWithPhoneNumber(
            auth,
            phoneNumber,
            recaptchaVerifier
        );
        return confirmationResult;
    } catch (error: any) {
        console.error('Error sending OTP:', error);
        
        // Provide more helpful error messages
        let errorMessage = 'Failed to send OTP';
        if (error.code === 'auth/invalid-phone-number') {
            errorMessage = 'Invalid phone number format';
        } else if (error.code === 'auth/too-many-requests') {
            errorMessage = 'Too many requests. Please try again later';
        } else if (error.code === 'auth/quota-exceeded') {
            errorMessage = 'SMS quota exceeded. Please contact support';
        } else if (error.message) {
            errorMessage = error.message;
        }
        
        throw new Error(errorMessage);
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
    if (!auth) return;
    try {
        await firebaseSignOut(auth);
    } catch (error: any) {
        console.error('Error signing out:', error);
        throw new Error(error.message || 'Failed to sign out');
    }
};

// Get current user
export const getCurrentUser = () => {
    return auth?.currentUser ?? null;
};
