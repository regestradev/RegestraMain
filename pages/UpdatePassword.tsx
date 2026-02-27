import React, { useState, useEffect } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { Lock, Loader2, CheckCircle, AlertTriangle, XCircle, RefreshCw, ArrowLeft } from 'lucide-react';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { Label } from '../components/ui/Label';
import { db } from '../services/db';
import { supabase } from '../lib/supabase';
import Logo from '../components/Logo';

export default function UpdatePassword() {
  const navigate = useNavigate();
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [checkingSession, setCheckingSession] = useState(true);
  const [hasSession, setHasSession] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isSuccess, setIsSuccess] = useState(false);

  const passwordsMatch = password && confirmPassword && password === confirmPassword;
  const passwordMismatch = password && confirmPassword && password !== confirmPassword;

  useEffect(() => {
    let mounted = true;
    
    const verifyAccess = async () => {
        // Ensure we actually have an active session to perform the update
        const { data: { session } } = await supabase.auth.getSession();
        
        if (mounted) {
            if (session) {
                setHasSession(true);
            } else {
                console.warn("UpdatePassword: No active session found.");
                setHasSession(false);
            }
            setCheckingSession(false);
        }
    };

    verifyAccess();

    return () => { mounted = false; };
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!passwordsMatch) {
      setError("Passwords do not match");
      return;
    }
    if (password.length < 6) {
      setError("Password must be at least 6 characters");
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const { error } = await db.auth.updateUser({ password });
      if (error) throw error;
      
      setIsSuccess(true);
      // Wait a moment then log out to clear the temporary recovery session
      setTimeout(async () => {
          await db.auth.signOut();
      }, 1000);
    } catch (err: any) {
      console.error("Update password error:", err);
      setError(err.message || "Failed to update password. Your session may have expired.");
    } finally {
      setLoading(false);
    }
  };

  if (checkingSession) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-gray-50 gap-6 p-4 text-center">
        <div className="relative">
            <div className="w-16 h-16 rounded-3xl bg-purple-100 flex items-center justify-center animate-pulse">
                 <Lock className="w-8 h-8 text-purple-600" />
            </div>
            <div className="absolute -top-1 -right-1">
                 <div className="w-4 h-4 bg-purple-600 rounded-full animate-ping"></div>
            </div>
        </div>
        <div>
            <h2 className="text-2xl font-black text-gray-900 tracking-tight">Accessing Secure Vault</h2>
            <p className="text-sm text-gray-500 mt-2 font-medium">Preparing your password update environment...</p>
        </div>
      </div>
    );
  }

  if (!hasSession && !isSuccess) {
    return (
      <div className="min-h-screen flex items-center justify-center py-12 px-4 sm:px-6 lg:px-8 bg-gray-50">
        <div className="max-w-md w-full bg-white p-10 rounded-3xl shadow-xl border border-gray-100 text-center animate-slide-up">
          <div className="mx-auto flex items-center justify-center w-20 h-20 bg-red-50 rounded-full mb-6">
            <AlertTriangle className="w-10 h-10 text-red-600" />
          </div>
          <h2 className="text-3xl font-black text-gray-900 mb-3 tracking-tight">Access Denied</h2>
          <p className="text-gray-600 mb-8 leading-relaxed">
            We couldn't verify your security token. This usually happens if the link has already been used or has expired for security reasons.
          </p>
          <div className="space-y-4">
            <Link to="/forgot-password">
                <Button className="w-full rounded-2xl h-14 text-lg font-bold shadow-lg">
                  <RefreshCw className="w-5 h-5 mr-2" /> Request New Link
                </Button>
            </Link>
            <Link to="/login" className="flex items-center justify-center text-sm font-bold text-gray-400 hover:text-purple-600 transition-colors uppercase tracking-widest">
                <ArrowLeft className="w-4 h-4 mr-2" /> Back to Login
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (isSuccess) {
    return (
      <div className="min-h-screen flex items-center justify-center py-12 px-4 sm:px-6 lg:px-8 bg-gray-50">
        <div className="max-w-md w-full bg-white p-10 rounded-3xl shadow-xl border border-gray-100 text-center animate-fade-in">
          <div className="mx-auto flex items-center justify-center w-20 h-20 bg-green-50 rounded-full mb-6">
            <CheckCircle className="w-10 h-10 text-green-600" />
          </div>
          <h2 className="text-3xl font-black text-gray-900 mb-3 tracking-tight">Success!</h2>
          <p className="text-gray-600 mb-8 leading-relaxed">
            Your password has been updated. You can now log in with your new credentials.
          </p>
          <Link to="/login">
            <Button className="w-full rounded-2xl h-14 text-lg font-bold shadow-lg">
              Return to Login
            </Button>
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center py-12 px-4 sm:px-6 lg:px-8 bg-gray-50">
      <div className="max-w-md w-full space-y-8 bg-white p-10 rounded-3xl shadow-xl border border-gray-100">
        <div className="text-center">
          <Link to="/">
            <Logo className="h-8 mx-auto mb-6" />
          </Link>
          <h2 className="text-3xl font-black text-gray-900 tracking-tight">Secure Update</h2>
          <p className="mt-2 text-sm text-gray-500 font-medium">
            Please enter your new secure password below.
          </p>
        </div>

        <form className="mt-8 space-y-6" onSubmit={handleSubmit}>
          <div className="space-y-4">
            <div className="space-y-1">
              <Label htmlFor="password" title="At least 6 characters" className="text-gray-700 font-bold ml-1">New Password</Label>
              <Input 
                id="password" 
                type="password" 
                required 
                minLength={6} 
                value={password} 
                onChange={(e) => setPassword(e.target.value)} 
                className="rounded-xl h-12" 
                placeholder="••••••••" 
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="confirmPassword" className="text-gray-700 font-bold ml-1">Confirm Password</Label>
              <div className="relative">
                <Input 
                    id="confirmPassword" 
                    type="password" 
                    required 
                    minLength={6} 
                    value={confirmPassword} 
                    onChange={(e) => setConfirmPassword(e.target.value)} 
                    className={`rounded-xl h-12 pr-10 ${passwordMismatch ? 'border-red-300 focus:ring-red-500' : ''}`} 
                    placeholder="••••••••" 
                />
                <div className="absolute right-3 top-1/2 -translate-y-1/2">
                    {passwordsMatch && <CheckCircle className="w-4 h-4 text-green-500" />}
                    {passwordMismatch && <XCircle className="w-4 h-4 text-red-500" />}
                </div>
              </div>
            </div>
          </div>

          {error && (
            <div className="bg-red-50 border border-red-100 rounded-2xl p-4 flex items-start gap-3 animate-slide-up">
                <AlertTriangle className="w-5 h-5 text-red-500 mt-0.5" />
                <p className="text-sm text-red-700 font-medium leading-relaxed">{error}</p>
            </div>
          )}

          <Button
            type="submit"
            className="w-full rounded-2xl h-14 text-lg font-bold shadow-xl bg-gradient-to-r from-purple-600 to-blue-500 hover:opacity-90 transition-transform active:scale-[0.98]"
            disabled={loading || !passwordsMatch || password.length < 6}
          >
            {loading ? <Loader2 className="w-5 h-5 animate-spin mr-2" /> : <RefreshCw className="w-5 h-5 mr-2" />}
            {loading ? 'Updating...' : 'Update Password'}
          </Button>
        </form>
      </div>
    </div>
  );
}