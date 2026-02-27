
import React, { useEffect, useState, useCallback } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import { 
  MapPin, Link as LinkIcon, Calendar, 
  Grid, Bookmark, Edit, UserPlus, UserCheck, Image as ImageIcon, Clock, Check, X, AlertCircle, Database, ClipboardCheck, RefreshCw, Loader2, Globe, ExternalLink
} from 'lucide-react';
import { Button } from '../components/ui/Button';
import { useUser } from '../context/UserContext';
import { db } from '../services/db';
import { User, Artwork, CollectionArtwork, DEFAULT_AVATAR_URL } from '../data/mock';
import EditProfileModal from '../components/EditProfileModal';
import { useLikedArtworks } from '../hooks/useLikedArtworks';
import { supabase } from '../lib/supabase';

const Stat = ({ value, label }: { value: number | string; label: string }) => (
  <div className="flex flex-col items-center px-8 first:pl-0 last:pr-0 border-r last:border-r-0 border-gray-100">
    <span className="block text-2xl font-black text-gray-900 tracking-tight">{value}</span>
    <span className="text-[11px] font-bold text-gray-400 uppercase tracking-[0.15em] mt-1">{label}</span>
  </div>
);

const Profile = () => {
  const { username } = useParams<{ username: string }>();
  const navigate = useNavigate();
  const { currentUser, setCurrentUser, refreshCurrentUser } = useUser();
  const [profileUser, setProfileUser] = useState<User | null>(null);
  const [artworks, setArtworks] = useState<Artwork[]>([]);
  const [loading, setLoading] = useState(true);
  
  const [showEditModal, setShowEditModal] = useState(false);
  const [hasIncomingRequest, setHasIncomingRequest] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [copiedRepair, setCopiedRepair] = useState(false);
  
  const { likedArtworks } = useLikedArtworks();

  const isOwnProfile = currentUser?.username === username;

  const loadProfile = useCallback(async () => {
    if (!username) return;
    setLoading(true);
    setHasIncomingRequest(false);
    setActionError(null);
    try {
      const user = await db.users.getProfileByUsername(username);
      setProfileUser(user);

      if (user) {
        const userArtworks = await db.artworks.getByArtist(user.id);
        setArtworks(userArtworks);

        if (currentUser && currentUser.id !== user.id) {
          const { data } = await supabase
            .from('follows')
            .select('status')
            .eq('follower_id', user.id)
            .eq('following_id', currentUser.id)
            .maybeSingle();
          
          if (data && data.status === 'pending') {
            setHasIncomingRequest(true);
          }
        }
      }
    } catch (error: any) {
      console.error("Failed to load profile", error);
      setActionError(error.message);
    } finally {
      setLoading(false);
    }
  }, [username, currentUser]);

  useEffect(() => {
    loadProfile();
  }, [loadProfile]); 

  const isFollowing = currentUser?.followingIds?.includes(profileUser?.id || '');
  const isRequested = currentUser?.followingIds?.includes(`pending:${profileUser?.id}`);

  const handleFollowToggle = async () => {
    if (!currentUser || !profileUser) return;
    setActionError(null);
    try {
        if (isFollowing || isRequested) {
            await db.users.unfollowUser(currentUser.id, profileUser.id);
        } else {
            await db.users.followUser(currentUser.id, profileUser.id);
        }
        await refreshCurrentUser();
        const updatedProfile = await db.users.getFullProfile(profileUser.id);
        setProfileUser(updatedProfile);
    } catch (e: any) {
        console.error("Follow error", e);
        setActionError(e.message || "Failed to update connection.");
    }
  };

  const copyRepairSqlFromAlert = () => {
    const repairSql = `
-- REGESTRA DATABASE REPAIR SCRIPT
GRANT ALL ON ALL TABLES IN SCHEMA public TO postgres, anon, authenticated, service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO postgres, anon, authenticated, service_role;
GRANT ALL ON ALL FUNCTIONS IN SCHEMA public TO postgres, anon, authenticated, service_role;
NOTIFY pgrst, 'reload schema';
SELECT 'Database schema successfully refreshed. You can now refresh your app.' as result;
    `.trim();

    navigator.clipboard.writeText(repairSql);
    setCopiedRepair(true);
    setTimeout(() => setCopiedRepair(false), 2000);
  };

  const handleAcceptRequest = async () => {
    if (!currentUser || !profileUser) return;
    setActionError(null);
    try {
      await db.users.acceptRequest(profileUser.id, currentUser.id);
      setHasIncomingRequest(false);
      await refreshCurrentUser();
      const updatedProfile = await db.users.getFullProfile(profileUser.id);
      setProfileUser(updatedProfile);
    } catch (e: any) {
      console.error("Failed to accept request", e);
      setActionError(e.message);
    }
  };

  const handleDeclineRequest = async () => {
    if (!currentUser || !profileUser) return;
    setActionError(null);
    try {
      await db.users.declineRequest(profileUser.id, currentUser.id);
      setHasIncomingRequest(false);
    } catch (e: any) {
      console.error("Failed to decline request", e);
      setActionError(e.message);
    }
  };

  const handleEditSave = useCallback(async (updates: Partial<User>) => {
    if (!profileUser) return;
    await db.users.updateProfile(profileUser.id, updates);
    
    // If username changed, we need to navigate to the new URL
    const newUsername = updates.username || profileUser.username;
    
    const updatedProfile = await db.users.getFullProfile(profileUser.id);
    if (updatedProfile) {
        setProfileUser(updatedProfile);
        if (isOwnProfile) await setCurrentUser(updatedProfile);
        
        if (newUsername !== username) {
            navigate(`/profile/${newUsername}`, { replace: true });
        }
    }
    setShowEditModal(false);
  }, [profileUser, isOwnProfile, setCurrentUser, username, navigate]);

  const handleDeleteProfile = async () => {
    if (!profileUser) return;
    try {
        await db.users.deleteProfile(profileUser.id);
        await db.auth.signOut();
        await setCurrentUser(null);
        navigate('/');
    } catch (error) {
        console.error("Failed to delete profile", error);
    }
  };

  const handleArtworkClick = (artwork: Artwork | CollectionArtwork) => {
    if ('artistId' in artwork) {
        navigate(`/artwork/${artwork.id}`);
    } else {
        navigate(`/collect/${profileUser?.id}/${artwork.id}`);
    }
  };

  if (loading && !profileUser) {
    return <div className="min-h-screen bg-gray-50 flex items-center justify-center"><Loader2 className="w-10 h-10 text-purple-600 animate-spin" /></div>;
  }

  if (!profileUser) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-gray-50 text-center p-4">
        <h2 className="text-2xl font-bold text-gray-900 mb-2 tracking-tight">User not found</h2>
        <Link to="/"><Button variant="outline" className="rounded-full">Go Home</Button></Link>
      </div>
    );
  }

  const collectionArtworks = profileUser?.collections?.flatMap(c => c.artworks) || [];

  return (
    <div className="min-h-screen bg-gray-50 pb-20 animate-fade-in">
      {/* Cover Image */}
      <div className="h-48 md:h-72 w-full bg-gray-300 relative overflow-hidden">
        {profileUser?.coverImage ? (
          <img src={profileUser.coverImage} alt="Cover" className="w-full h-full object-cover" />
        ) : (
          <div className="w-full h-full bg-gradient-to-br from-purple-600 via-purple-500 to-blue-600"></div>
        )}
        <div className="absolute inset-0 bg-black/10"></div>
      </div>

      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="relative -mt-20 sm:-mt-24 mb-10 flex flex-col items-start">
          <div className="flex flex-col md:flex-row md:items-end justify-between w-full gap-6">
            <div className="relative group">
               <img 
                 src={profileUser?.avatar || DEFAULT_AVATAR_URL} 
                 alt={profileUser?.name} 
                 className="w-32 h-32 sm:w-44 sm:h-44 rounded-3xl border-4 border-white shadow-xl bg-white object-cover"
               />
               {profileUser?.role === 'artist' && (
                  <div className="absolute -bottom-2 -right-2 bg-purple-600 text-white p-2 rounded-xl shadow-lg border-2 border-white">
                      <ImageIcon className="w-5 h-5" />
                  </div>
               )}
            </div>

            <div className="flex-1 pb-2">
               <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="space-y-1">
                      <h1 className="text-4xl font-black text-gray-900 tracking-tight leading-none">{profileUser?.name}</h1>
                      <div className="flex items-center gap-2">
                        <span className="text-gray-500 font-bold text-lg">@{profileUser?.username}</span>
                        {profileUser?.role === 'artist' && (
                           <span className="px-2 py-0.5 bg-purple-50 text-purple-700 text-[10px] font-black uppercase tracking-widest rounded-md border border-purple-100">PRO Artist</span>
                        )}
                      </div>
                  </div>
                  <div className="flex gap-3">
                    {isOwnProfile ? (
                      <Button variant="outline" className="rounded-xl font-bold shadow-sm" onClick={() => setShowEditModal(true)}>
                        <Edit className="w-4 h-4 mr-2" /> Edit Profile
                      </Button>
                    ) : (
                      <>
                        {hasIncomingRequest ? (
                          <>
                            <Button className="rounded-xl bg-green-600 hover:bg-green-700 text-white font-bold" onClick={handleAcceptRequest}>
                              <Check className="w-4 h-4 mr-2" /> Accept
                            </Button>
                            <Button variant="outline" className="rounded-xl border-red-200 text-red-600 hover:bg-red-50 font-bold" onClick={handleDeclineRequest}>
                              <X className="w-4 h-4 mr-2" /> Decline
                            </Button>
                          </>
                        ) : (
                          <Button 
                            variant={isFollowing ? "outline" : isRequested ? "outline" : "default"} 
                            className="rounded-xl min-w-[140px] font-bold shadow-sm"
                            onClick={handleFollowToggle}
                          >
                            {isFollowing ? <><UserCheck className="w-4 h-4 mr-2" /> Connected</> : isRequested ? <><Clock className="w-4 h-4 mr-2" /> Requested</> : <><UserPlus className="w-4 h-4 mr-2" /> Connect</>}
                          </Button>
                        )}
                        <Link to={`/messages?new=${profileUser.id}`}>
                          <Button variant="outline" className="rounded-xl font-bold shadow-sm">Message</Button>
                        </Link>
                      </>
                    )}
                  </div>
               </div>
            </div>
          </div>

          <div className="mt-8 w-full bg-white rounded-3xl shadow-sm border border-gray-100 p-8">
            <div className="flex flex-col lg:flex-row gap-10">
              <div className="flex-1 space-y-6">
                <div>
                  <h2 className="text-xs font-black text-gray-400 uppercase tracking-[0.2em] mb-3">About</h2>
                  <p className="text-gray-700 text-lg leading-relaxed font-medium">
                    {profileUser?.bio || "No bio shared yet."}
                  </p>
                </div>
                
                <div className="flex flex-wrap items-center gap-x-8 gap-y-3 text-sm font-bold">
                    {profileUser?.location && (
                      <div className="flex items-center gap-2 text-gray-500">
                        <MapPin className="w-4 h-4 text-purple-500" />
                        <span>{profileUser.location}</span>
                      </div>
                    )}
                    {profileUser?.website && (
                      <a href={`https://${profileUser.website}`} target="_blank" rel="noopener noreferrer" className="flex items-center gap-2 text-purple-600 hover:text-purple-700 transition-colors group">
                        <Globe className="w-4 h-4" />
                        <span>{profileUser.website}</span>
                        <ExternalLink className="w-3 h-3 opacity-0 group-hover:opacity-100 transition-opacity" />
                      </a>
                    )}
                    <div className="flex items-center gap-2 text-gray-500">
                      <Calendar className="w-4 h-4 text-purple-500" />
                      <span>Joined {profileUser?.joinDate}</span>
                    </div>
                </div>

                {profileUser?.role === 'artist' && profileUser.commissionStatus && profileUser.commissionStatus !== 'Not Available' && (
                  <div className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-black uppercase tracking-widest ${profileUser.commissionStatus === 'Open' ? 'bg-green-50 text-green-700 border border-green-100' : 'bg-red-50 text-red-700 border border-red-100'}`}>
                      <div className={`w-2 h-2 rounded-full ${profileUser.commissionStatus === 'Open' ? 'bg-green-500 animate-pulse' : 'bg-red-500'}`}></div>
                      {profileUser.commissionStatus === 'Open' ? 'Open for Commissions' : 'Commissions Closed'}
                  </div>
                )}
              </div>

              <div className="flex items-center lg:items-start lg:justify-end lg:pt-4">
                <div className="flex bg-gray-50/50 p-6 rounded-2xl border border-gray-100 shadow-inner">
                  <Stat value={profileUser?.role === 'artist' ? (profileUser?.stats.artworks ?? artworks.length) : collectionArtworks.length} label={profileUser?.role === 'artist' ? 'Artworks' : 'Collected'} />
                  <Stat value={profileUser?.stats.followers || 0} label="Connections" />
                </div>
              </div>
            </div>
          </div>
        </div>

        {actionError && (
          <div className="mb-8 p-4 rounded-xl bg-red-50 border border-red-100 text-red-800 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <AlertCircle className="w-5 h-5 text-red-500" />
              <p className="text-sm font-medium">{actionError}</p>
            </div>
            <button onClick={() => setActionError(null)} className="p-1 hover:bg-red-100 rounded-full"><X className="w-4 h-4" /></button>
          </div>
        )}

        <div className="animate-fade-in mb-12">
            <div className="flex items-center justify-between mb-8">
                <h2 className="text-3xl font-black text-gray-900 tracking-tighter flex items-center gap-3">
                    {profileUser?.role === 'artist' ? <Grid className="w-8 h-8 text-purple-600" /> : <Bookmark className="w-8 h-8 text-purple-600" />}
                    {profileUser?.role === 'artist' ? 'Artworks' : 'Collection'}
                </h2>
                {isOwnProfile && (
                   <Link to="/upload">
                      <Button variant="ghost" className="rounded-xl text-purple-600 font-bold hover:bg-purple-50">Add New</Button>
                   </Link>
                )}
            </div>

            {(artworks.length > 0 || collectionArtworks.length > 0) ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-8">
                    {(profileUser?.role === 'artist' ? artworks : collectionArtworks).map((artwork) => (
                        <div key={artwork.id} className="group relative bg-white rounded-3xl shadow-sm hover:shadow-2xl transition-all cursor-pointer overflow-hidden aspect-[3/4] border border-gray-100" onClick={() => handleArtworkClick(artwork)}>
                            <img src={artwork.image} alt={artwork.title} className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-110" />
                            <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/20 to-transparent opacity-0 group-hover:opacity-100 transition-opacity flex flex-col justify-end p-6">
                                <h3 className="text-white text-xl font-black truncate leading-tight">{artwork.title}</h3>
                                {'artistName' in artwork ? (
                                    <p className="text-white/70 text-sm font-bold mt-1 truncate">Artist: {artwork.artistName}</p>
                                ) : (
                                    <div className="flex items-center justify-between text-white/70 text-xs font-black uppercase tracking-widest mt-2">
                                        <span>{artwork.likes} Appreciations</span>
                                    </div>
                                )}
                            </div>
                        </div>
                    ))}
                </div>
            ) : (
                <div className="text-center py-24 bg-white rounded-3xl border-2 border-dashed border-gray-100">
                    <ImageIcon className="w-10 h-10 text-gray-300 mx-auto mb-4" />
                    <h3 className="text-xl font-black text-gray-900 tracking-tight">Empty Vision</h3>
                    <p className="text-gray-500 mt-1">This space is ready for some creative energy.</p>
                </div>
            )}
        </div>
      </div>

      {showEditModal && (
        <EditProfileModal
          user={profileUser}
          onClose={() => setShowEditModal(false)}
          onSave={handleEditSave}
          onDelete={handleDeleteProfile}
        />
      )}
    </div>
  );
};

export default Profile;
