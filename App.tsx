
import React from 'react';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import Layout from './layout/Layout';
import { UserProvider } from './context/UserContext';
import ScrollToTop from './components/ScrollToTop';

// Import pages directly for instant navigation
import Landing from './pages/Landing';
import Login from './pages/Login';
import SignUp from './pages/SignUp';
import Profile from './pages/Profile';
import UploadArtwork from './pages/UploadArtwork';
import Messages from './pages/Messages';
import AuthCallback from './pages/AuthCallback';
import ForgotPassword from './pages/ForgotPassword';
import UpdatePassword from './pages/UpdatePassword';
import Welcome from './pages/Welcome';
import MagicLink from './pages/MagicLink';
import ArtworkView from './pages/ArtworkView';

function App() {
  return (
    <UserProvider>
      <BrowserRouter>
        <ScrollToTop />
        <Routes>
          <Route element={<Layout />}>
            {/* 
              This is the explicit redirect target for password resets.
              It ensures that if Supabase correctly uses our redirectTo URL, it's handled.
            */}
            <Route path="/auth-callback" element={<AuthCallback />} />
            
            {/* Standard application routes */}
            <Route path="/" element={<Landing />} />
            <Route path="/login" element={<Login />} />
            <Route path="/sign-up" element={<SignUp />} />
            <Route path="/welcome" element={<Welcome />} />
            <Route path="/forgot-password" element={<ForgotPassword />} />
            <Route path="/magic-link" element={<MagicLink />} />
            <Route path="/update-password" element={<UpdatePassword />} />
            <Route path="/profile/:username" element={<Profile />} />
            <Route path="/upload" element={<UploadArtwork />} />
            <Route path="/messages" element={<Messages />} />
            
            {/* Viewing artwork / collection items as pages */}
            <Route path="/artwork/:artworkId" element={<ArtworkView type="artwork" />} />
            <Route path="/collect/:userId/:artworkId" element={<ArtworkView type="collection" />} />
            
            {/* Catch-all */}
            <Route path="*" element={<Landing />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </UserProvider>
  );
}

export default App;
