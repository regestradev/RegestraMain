
import React, { useState, useEffect } from "react";
import { Link, Navigate } from "react-router-dom";
import { Button } from "../components/ui/Button";
import { ArrowRight, Sparkles, Users, Palette, Loader2 } from "lucide-react";
import { Artwork, CollectionArtwork } from "../data/mock";
import { db } from "../services/db";
import { useUser } from "../context/UserContext";
import SocialFeed from "../components/SocialFeed";
import { supabase } from "../lib/supabase";

// Helper function to shuffle an array using the Fisher-Yates algorithm
const shuffleArray = <T,>(array: T[]): T[] => {
  const newArray = [...array];
  for (let i = newArray.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [newArray[i], newArray[j]] = [newArray[j], newArray[i]];
  }
  return newArray;
};

/**
 * Normalizes a URL to get a unique identifier for an image, ignoring query parameters.
 */
const getNormalizedUrl = (url: string): string => {
  if (!url) return "";
  try {
    const urlObj = new URL(url);
    if (urlObj.hostname.includes('unsplash.com')) {
      return urlObj.pathname;
    }
    return urlObj.hostname + urlObj.pathname;
  } catch (e) {
    return url.replace(/^https?:\/\//, '').split('?')[0];
  }
};

const ArtworkSample: React.FC<{ image: string; index: number }> = ({ image, index }) => {
  const getOptimizedUrl = (url: string): string => {
    if (!url || url.startsWith('data:')) {
      return url;
    }

    try {
      const urlObj = new URL(url);
      
      // Only transform Supabase Storage URLs
      if (urlObj.hostname.endsWith('supabase.co')) {
        // Don't re-transform if width is already specified
        if (urlObj.searchParams.has('width')) {
          return url;
        }
        
        urlObj.searchParams.set('width', '500');
        urlObj.searchParams.set('quality', '75');
        urlObj.searchParams.set('resize', 'cover');
        return urlObj.toString();
      }
      
      // Return original URL for other hosts (like Unsplash which may be pre-optimized)
      return url;
    } catch (e) {
      // If URL parsing fails for any reason, just return the original string
      return url;
    }
  };

  const optimizedImage = getOptimizedUrl(image);

  return (
    <div 
      className="group bg-white rounded-2xl overflow-hidden shadow-sm hover:shadow-xl transition-all duration-300 animate-fade-in"
      style={{ animationDelay: `${index * 50}ms` }}
    >
      <div className="relative aspect-[3/4] overflow-hidden bg-gray-100">
        <img 
          src={optimizedImage} 
          alt={`Artwork ${index + 1}`} 
          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-700"
          loading="lazy"
          onError={(e) => {
            (e.target as HTMLImageElement).src = 'https://images.unsplash.com/photo-1550684848-fac1c5b4e853?w=800&q=80';
          }}
        />
        <div className="absolute inset-0 bg-black/0 group-hover:bg-black/5 transition-colors duration-300" />
      </div>
    </div>
  );
};

export default function Landing() {
  const { currentUser } = useUser();
  const [artworks, setArtworks] = useState<(Artwork | CollectionArtwork)[]>([]);
  const [loading, setLoading] = useState(true);

  const ARTWORK_COUNT = 15;

  useEffect(() => {
    let isMounted = true;

    async function fetchArtworks() {
      try {
        setLoading(true);
        
        // 1. Fetch public artworks
        const artistArtworks = await db.artworks.getAll(30);

        // 2. Specifically fetch Regestra profile to show their collection to everyone
        const { data: regProfile } = await supabase
            .from('profiles')
            .select('collections')
            .eq('username', 'regestra')
            .maybeSingle();

        const regCollections: CollectionArtwork[] = regProfile?.collections || [];
        
        const combined = [...artistArtworks, ...regCollections];
        
        // Filter out duplicates and invalid images
        const uniqueArtworksMap = new Map<string, Artwork | CollectionArtwork>();
        for (const art of combined) {
          if (!art.image && !('image' in art)) continue;
          const imgUrl = (art as any).image || (art as any).image_url;
          if (!imgUrl) continue;
          
          const normalizedUrl = getNormalizedUrl(imgUrl);
          if (!uniqueArtworksMap.has(normalizedUrl)) {
            uniqueArtworksMap.set(normalizedUrl, art);
          }
        }
        
        const displayArtworks = Array.from(uniqueArtworksMap.values());
        
        if (isMounted) {
          setArtworks(shuffleArray(displayArtworks).slice(0, ARTWORK_COUNT));
        }
      } catch (error) {
        console.error("Failed to load artworks", error);
        if (isMounted) {
            setArtworks([]);
        }
      } finally {
        if (isMounted) {
          setLoading(false);
        }
      }
    }

    if (!currentUser) {
        fetchArtworks();
    }

    return () => { isMounted = false; };
  }, [currentUser]);

  // If user is logged in, show the social feed instead of the public landing page.
  if (currentUser) {
      return <SocialFeed />;
  }

  return (
    <div className="min-h-screen">
      {/* Hero Section */}
      <section className="relative overflow-hidden bg-gradient-to-br from-purple-600 via-purple-500 to-blue-500 text-white">
        <div className="absolute inset-0 bg-[url('https://images.unsplash.com/photo-1561214115-f2f134cc4912?w=1200')] opacity-10 bg-cover bg-center"></div>
        
        <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-24 md:py-32">
          <div className="text-center max-w-4xl mx-auto">
            <div className="inline-flex items-center gap-2 bg-white/20 backdrop-blur-sm rounded-full px-4 py-2 mb-8 animate-fade-in">
              <Sparkles className="w-4 h-4" />
              <span className="text-sm font-medium">The platform for your art</span>
            </div>
            
            <h1 className="text-5xl md:text-7xl font-bold tracking-tight mb-6 animate-slide-up">
              Showcase Your<br />Creative Vision
            </h1>
            
            <p className="text-xl md:text-2xl text-purple-100 mb-10 max-w-2xl mx-auto animate-fade-in">
              Join thousands of artists and art lovers sharing their work, building their portfolio, and connecting with a vibrant creative community.
            </p>
            
          </div>
        </div>

        <div className="absolute -bottom-[2px] left-0 right-0 z-10 pointer-events-none">
          <svg viewBox="0 0 1440 120" fill="none" xmlns="http://www.w3.org/2000/svg" className="w-full h-auto block">
            <path d="M0 120L60 105C120 90 240 60 360 45C480 30 600 30 720 37.5C840 45 960 60 1080 67.5C1200 75 1320 75 1380 75L1440 75V120H1380C1320 120 1200 120 1080 120C960 120 840 120 720 120C600 120 480 120 360 120C240 120 120 120 60 120H0Z" fill="#F9FAFB"/>
          </svg>
        </div>
      </section>

      {/* Featured Artworks Grid */}
      <section className="py-20 bg-gray-50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center mb-16">
            <h2 className="text-4xl md:text-5xl font-bold text-gray-900 mb-4">
              Discover Amazing Art
            </h2>
            <p className="text-xl text-gray-600 max-w-2xl mx-auto">
              Browse through a curated collection of artwork from talented creators around the world
            </p>
          </div>

          {loading && artworks.length === 0 ? (
             <div className="flex justify-center py-20">
                <Loader2 className="w-10 h-10 text-purple-600 animate-spin" />
             </div>
          ) : (
             <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-8 mb-12">
               {artworks.map((artwork, idx) => (
                 <ArtworkSample 
                   key={`${artwork.id}-${idx}`} 
                   image={(artwork as any).image || (artwork as any).image_url} 
                   index={idx} 
                 />
               ))}
             </div>
          )}
        </div>
      </section>

      {/* Features Section */}
      <section className="py-20 bg-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center mb-16">
            <h2 className="text-4xl md:text-5xl font-bold text-gray-900 mb-4">
              Everything You Need
            </h2>
            <p className="text-xl text-gray-600 max-w-2xl mx-auto">
              Professional tools designed specifically for artists and art lovers
            </p>
          </div>

          <div className="grid md:grid-cols-3 gap-8">
            <div className="text-center p-8 rounded-2xl bg-violet-50 hover:shadow-lg transition-shadow">
              <div className="w-16 h-16 mx-auto mb-6 bg-gradient-to-br from-purple-600 to-blue-500 rounded-2xl flex items-center justify-center">
                <Palette className="w-8 h-8 text-white" />
              </div>
              <h3 className="text-2xl font-bold text-gray-900 mb-3">Beautiful Portfolio</h3>
              <p className="text-gray-600">
                Create a stunning online portfolio that showcases your work in the best light
              </p>
            </div>

            <div className="text-center p-8 rounded-2xl bg-violet-50 hover:shadow-lg transition-shadow">
              <div className="w-16 h-16 mx-auto mb-6 bg-gradient-to-br from-blue-600 to-purple-500 rounded-2xl flex items-center justify-center">
                <Users className="w-8 h-8 text-white" />
              </div>
              <h3 className="text-2xl font-bold text-gray-900 mb-3">Connect & Share</h3>
              <p className="text-gray-600">
                Build your audience and connect with other artists in our vibrant community
              </p>
            </div>

            <div className="text-center p-8 rounded-2xl bg-violet-50 hover:shadow-lg transition-shadow">
              <div className="w-16 h-16 mx-auto mb-6 bg-gradient-to-br from-purple-600 to-blue-500 rounded-2xl flex items-center justify-center">
                <Sparkles className="w-8 h-8 text-white" />
              </div>
              <h3 className="text-2xl font-bold text-gray-900 mb-3">Easy Publishing</h3>
              <p className="text-gray-600">
                Upload and publish your artwork with just a few clicks - no technical skills needed
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* CTA Section */}
      <section className="py-20 bg-gradient-to-r from-purple-600 to-blue-500 text-white">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
          <h2 className="text-4xl md:text-5xl font-bold mb-6">
            Ready to Share Your Art?
          </h2>
          <p className="text-xl text-purple-100 mb-10">
            Join thousands of artists and art lovers who trust Regestra to showcase their creative work
          </p>
          <div className="flex justify-center gap-4">
            <Link to="/sign-up">
              <Button size="xl" variant="primary-light" className="rounded-full font-semibold shadow-xl">
                Get Started Free
                <ArrowRight className="ml-2 w-5 h-5" />
              </Button>
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
