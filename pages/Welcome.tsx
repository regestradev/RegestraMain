
import React from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle } from 'lucide-react';
import { Button } from '../components/ui/Button';
import Logo from '../components/Logo';

export default function Welcome() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50 p-4">
      <div className="max-w-md w-full bg-white rounded-2xl shadow-xl p-8 text-center animate-fade-in border border-gray-100">
        <div className="flex justify-center mb-8">
            <Logo className="h-10" />
        </div>
        <div className="mx-auto w-20 h-20 bg-green-100 rounded-full flex items-center justify-center mb-6 shadow-sm">
            <CheckCircle className="w-10 h-10 text-green-600" />
        </div>
        <h1 className="text-3xl font-bold text-gray-900 mb-3">Congratulations!</h1>
        <p className="text-gray-600 mb-8 text-lg leading-relaxed">
            Your email has been successfully verified.<br/>
            You are now ready to showcase your vision and connect with the community.
        </p>
        <Link to="/">
            <Button size="lg" className="w-full rounded-full text-lg py-6 shadow-lg shadow-purple-200">
                Continue to Regestra
            </Button>
        </Link>
      </div>
    </div>
  );
}
