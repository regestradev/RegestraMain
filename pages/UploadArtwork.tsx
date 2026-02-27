import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Upload, X, Loader2, Bookmark, AlertCircle, Sparkles, Wand2, RefreshCw, Palette, ImagePlus, DollarSign, Eye, EyeOff, ShieldAlert, Database, ClipboardCheck, ExternalLink } from 'lucide-react';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { Label } from '../components/ui/Label';
import { Textarea } from '../components/ui/Textarea';
import { db } from '../services/db';
import { useUser } from '../context/UserContext';
import ApiKeyModal from '../components/ApiKeyModal';

type UploadMode = 'upload' | 'ai_studio';

export default function UploadArtwork() {
  const navigate = useNavigate();
  const { currentUser } = useUser();
  const [mode, setMode] = useState<UploadMode>('upload');
  const [formData, setFormData] = useState({
    title: '',
    description: '',
    tags: '',
    artistName: '', 
    prompt: '',
    price: '',
    // Changed: default is now true
    isPriceVisible: true
  });
  
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isSuggestingPrice, setIsSuggestingPrice] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showApiKeyModal, setShowApiKeyModal] = useState(false);
  const [copiedSql, setCopiedSql] = useState(false);

  const isArtist = currentUser?.role === 'artist';
  const isSyncError = error?.includes('SYNC ERROR') || error?.includes('cache') || error?.includes('SCHEMA MISMATCH');

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0];
      setImageFile(file);
      setPreviewUrl(URL.createObjectURL(file));
      setError(null);
    }
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const { name, value, type } = e.target;
    setFormData(prev => ({ 
      ...prev, 
      [name]: type === 'checkbox' ? (e.target as HTMLInputElement).checked : value 
    }));
    setError(null);
  };

  const copyRepairSql = () => {
    const sql = `-- REGESTRA FINAL REPAIR & SYNC (V13)
-- Fixes schema mismatch errors by ensuring columns exist and forcing an API cache reload.

-- 1. Ensure Types exist
DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'commission_status_enum') THEN
        CREATE TYPE public.commission_status_enum AS ENUM ('Open', 'Closed', 'Not Available');
    END IF;
END $$;

-- 2. Add Pricing columns to artworks table
ALTER TABLE public.artworks ADD COLUMN IF NOT EXISTS price numeric(10,2);
-- Default set to true for visibility
ALTER TABLE public.artworks ADD COLUMN IF NOT EXISTS is_price_visible boolean NOT NULL DEFAULT true;

-- 3. Add Article Metadata to social_posts table
ALTER TABLE public.social_posts ADD COLUMN IF NOT EXISTS article_url text;
ALTER TABLE public.social_posts ADD COLUMN IF NOT EXISTS article_title text;
ALTER TABLE public.social_posts ADD COLUMN IF NOT EXISTS article_description text;
ALTER TABLE public.social_posts ADD COLUMN IF NOT EXISTS article_image text;

-- 4. Add Commission Status to profiles table
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS commission_status public.commission_status_enum DEFAULT 'Not Available';

-- 5. Safely Reset Core RLS Policies
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Public profiles" ON public.profiles;
CREATE POLICY "Public profiles" ON public.profiles FOR SELECT USING (true);
DROP POLICY IF EXISTS "User update own profile" ON public.profiles;
CREATE POLICY "User update own profile" ON public.profiles FOR UPDATE USING (auth.uid() = id);

ALTER TABLE public.artworks ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Public artworks" ON public.artworks;
CREATE POLICY "Public artworks" ON public.artworks FOR SELECT USING (true);
DROP POLICY IF EXISTS "Artist insert own" ON public.artworks;
CREATE POLICY "Artist insert own" ON public.artworks FOR INSERT WITH CHECK (auth.uid() = artist_id);
DROP POLICY IF EXISTS "Artist update own" ON public.artworks;
CREATE POLICY "Artist update own" ON public.artworks FOR UPDATE USING (auth.uid() = artist_id);

ALTER TABLE public.social_posts ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Public posts" ON public.social_posts;
CREATE POLICY "Public posts" ON public.social_posts FOR SELECT USING (true);
DROP POLICY IF EXISTS "User insert own post" ON public.social_posts;
CREATE POLICY "User insert own post" ON public.social_posts FOR INSERT WITH CHECK (auth.uid() = author_id);

-- 6. CRITICAL: Force API Cache Reload
NOTIFY pgrst, 'reload schema';

SELECT 'Database Sync V13 Successful! Please hard refresh your browser tab now.' as result;`.trim();
    navigator.clipboard.writeText(sql);
    setCopiedSql(true);
    setTimeout(() => setCopiedSql(false), 3000);
  };

  const handleForceSync = () => {
    // Programmatic hard reload
    window.location.reload();
  };

  const handleSuggestPrice = async () => {
    if (!previewUrl) {
      setError("Please upload or generate an image first.");
      return;
    }
    
    setIsSuggestingPrice(true);
    setError(null);

    try {
      const response = await fetch(previewUrl);
      const blob = await response.blob();
      const reader = new FileReader();
      
      const base64Promise = new Promise<string>((resolve) => {
        reader.onloadend = () => resolve((reader.result as string).split(',')[1]);
        reader.readAsDataURL(blob);
      });

      const base64Data = await base64Promise;

      const apiResponse = await fetch('/.netlify/functions/gemini-proxy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: 'suggest-price',
          image: { mimeType: blob.type, data: base64Data },
          title: formData.title,
          description: formData.description
        })
      });

      if (!apiResponse.ok) throw new Error("AI price suggestion failed.");
      
      const data = await apiResponse.json();
      setFormData(prev => ({ ...prev, price: data.suggestedPrice.toString() }));
    } catch (err: any) {
      console.error("Price suggestion error:", err);
      setError("Regestra couldn't analyze the image for pricing. Try adding a title and description first.");
    } finally {
      setIsSuggestingPrice(false);
    }
  };

  const handleGenerateAI = async () => {
    if (!formData.prompt.trim()) return;
    
    setIsGenerating(true);
    setError(null);

    try {
      const apiResponse = await fetch('/.netlify/functions/gemini-proxy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: 'generate',
          prompt: formData.prompt
        })
      });

      if (apiResponse.status === 429) {
        setShowApiKeyModal(true);
        throw new Error("Your API key has exceeded its quota.");
      }
      if (!apiResponse.ok) {
        const errorData = await apiResponse.json();
        throw new Error(errorData.error || `Server error: ${apiResponse.statusText}`);
      }

      const response = await apiResponse.json();
      const imagePart = response.candidates?.[0]?.content?.parts?.find(part => part.inlineData);
      
      if (imagePart?.inlineData) {
        const base64Data = imagePart.inlineData.data;
        const mimeType = imagePart.inlineData.mimeType;
        const dataUrl = `data:${mimeType};base64,${base64Data}`;
        
        setPreviewUrl(dataUrl);
        const blob = await (await fetch(dataUrl)).blob();
        const file = new File([blob], "ai_generated_art.png", { type: mimeType });
        setImageFile(file);
      } else {
        throw new Error("AI generation returned no image.");
      }
    } catch (err: any) {
      setError(err.message || "Image generation failed.");
    } finally {
      setIsGenerating(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser || !imageFile) return;

    setLoading(true);
    setError(null);

    try {
      const publicUrl = await db.storage.uploadImage('artworks', imageFile);
      const priceValue = formData.price ? parseFloat(formData.price) : undefined;

      if (isArtist) {
        await db.artworks.create({
            artist_id: currentUser.id,
            title: formData.title,
            description: formData.description,
            image_url: publicUrl,
            tags: formData.tags.split(',').map(tag => tag.trim().toLowerCase()).filter(Boolean),
            likes_count: 0,
            price: priceValue,
            is_price_visible: formData.isPriceVisible
        });
      } else {
        await db.collections.add(currentUser.id, {
            id: `c${Date.now()}`,
            title: formData.title,
            artistName: formData.artistName,
            image: publicUrl,
            description: formData.description
        });
      }

      navigate(`/profile/${currentUser.username}`);
    } catch (err: any) {
      console.error("Upload failed", err);
      setError(err.message || "Failed to publish artwork.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
    <div className="bg-gray-50/50 min-h-screen py-12 px-4 sm:px-6 lg:px-8">
      <div className="max-w-2xl mx-auto bg-white rounded-3xl shadow-2xl shadow-purple-100/50 border border-gray-100 overflow-hidden flex flex-col animate-slide-up">
        <div className="p-8 border-b border-gray-50 flex justify-between items-start bg-white">
          <div className="space-y-1">
            <h1 className="text-4xl font-black text-gray-900 tracking-tighter leading-none">
                {isArtist ? 'Create Art' : 'Add Artwork'}
            </h1>
            <p className="text-gray-400 text-[15px] font-medium leading-relaxed">Transform your vision into reality.</p>
          </div>
          <Button variant="ghost" size="icon" onClick={() => navigate(-1)} className="rounded-full hover:bg-gray-50">
            <X className="w-5 h-5 text-gray-400" />
          </Button>
        </div>

        <div className="px-8 pt-8">
          <div className="flex bg-gray-100/80 p-1.5 rounded-2xl border border-gray-200/50">
            <button 
              type="button"
              onClick={() => setMode('upload')}
              className={`flex-1 flex items-center justify-center gap-2.5 py-3.5 text-sm font-black uppercase tracking-widest rounded-xl transition-all duration-300 ${mode === 'upload' ? 'bg-white text-gray-900 shadow-md ring-1 ring-black/5' : 'text-gray-400 hover:text-gray-600'}`}
            >
              <Upload className={`w-4 h-4 ${mode === 'upload' ? 'text-purple-600' : ''}`} /> Upload File
            </button>
            <button 
              type="button"
              onClick={() => setMode('ai_studio')}
              className={`flex-1 flex items-center justify-center gap-2.5 py-3.5 text-sm font-black uppercase tracking-widest rounded-xl transition-all duration-300 ${mode === 'ai_studio' ? 'bg-white text-purple-600 shadow-md ring-1 ring-black/5' : 'text-gray-400 hover:text-gray-600'}`}
            >
              <Sparkles className={`w-4 h-4 ${mode === 'ai_studio' ? 'text-purple-600' : ''}`} /> AI Art Studio
            </button>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="p-8 space-y-8 flex-1">
          {error && (
            <div className={`p-6 rounded-2xl animate-slide-up shadow-sm border ${isSyncError ? 'bg-amber-50 border-amber-200 text-amber-900' : 'bg-red-50 border-red-200 text-red-900'}`}>
                <div className="flex items-start gap-4">
                    {isSyncError ? <ShieldAlert className="w-8 h-8 flex-shrink-0 text-amber-600 mt-0.5" /> : <AlertCircle className="w-6 h-6 flex-shrink-0 text-red-500 mt-1" />}
                    <div className="flex-1">
                        <p className="font-black text-lg tracking-tight">{isSyncError ? 'Schema Mismatch' : 'Upload Failed'}</p>
                        <p className="text-sm leading-relaxed mt-1">{error}</p>
                        
                        {isSyncError && (
                          <div className="mt-4 p-4 bg-white/50 rounded-xl border border-amber-200">
                             <p className="text-xs font-bold uppercase tracking-wider mb-3">Quick Repair Steps:</p>
                             <ol className="text-xs space-y-3 list-decimal ml-4 mb-4 font-medium">
                                 <li>Run the fix script from the button below in your Supabase <b>SQL Editor</b>.</li>
                                 <li>Click <b>Force Sync & Reload</b> below to refresh your session.</li>
                             </ol>
                             <div className="flex flex-wrap gap-2">
                                <Button type="button" size="sm" variant="default" onClick={copyRepairSql} className="h-10 px-6 rounded-xl shadow-lg flex-1">
                                    {copiedSql ? <><ClipboardCheck className="w-4 h-4 mr-2" /> Copied!</> : <><Database className="w-4 h-4 mr-2" /> Copy Fix SQL</>}
                                </Button>
                                <Button type="button" size="sm" variant="outline" onClick={handleForceSync} className="h-10 px-6 rounded-xl border-amber-300 text-amber-800 bg-white hover:bg-amber-50 flex-1">
                                    <RefreshCw className="w-4 h-4 mr-2" /> Force Sync & Reload
                                </Button>
                             </div>
                             <div className="mt-2 text-center">
                                <a href="https://supabase.com/dashboard/project/_/sql" target="_blank" rel="noopener noreferrer" className="text-[10px] font-black uppercase text-amber-600 hover:underline">
                                    Open Supabase Editor <ExternalLink className="w-2.5 h-2.5 inline ml-1" />
                                </a>
                             </div>
                          </div>
                        )}
                    </div>
                </div>
            </div>
          )}

          {mode === 'ai_studio' && (
            <div className="space-y-4 animate-fade-in bg-purple-50/30 p-6 rounded-2xl border border-purple-100/50">
              <div className="space-y-3">
                <div className="flex items-center gap-2">
                    <Palette className="w-4 h-4 text-purple-600" />
                    <Label htmlFor="prompt" className="text-[12px] font-black text-purple-700 uppercase tracking-widest">Masterpiece Prompt</Label>
                </div>
                <div className="relative">
                  <Textarea 
                    id="prompt" 
                    name="prompt" 
                    value={formData.prompt} 
                    onChange={handleChange} 
                    placeholder="E.g. 'A futuristic city made of crystal with neon waterfalls...'" 
                    className="rounded-2xl border-purple-100 bg-white focus:ring-purple-500 pr-12 min-h-[110px] leading-relaxed text-[15px] shadow-sm"
                  />
                  <div className="absolute right-3 bottom-3">
                      <Button 
                        type="button"
                        className="rounded-xl w-10 h-10 shadow-lg bg-purple-600 hover:bg-purple-700 transition-transform active:scale-95"
                        onClick={handleGenerateAI}
                        disabled={isGenerating || !formData.prompt.trim()}
                        size="icon"
                      >
                        {isGenerating ? <RefreshCw className="w-5 h-5 animate-spin" /> : <Wand2 className="w-5 h-5" />}
                      </Button>
                  </div>
                </div>
              </div>
            </div>
          )}

          <div className="space-y-3">
            <div className="flex items-center gap-2 px-1">
                <ImagePlus className="w-4 h-4 text-gray-400" />
                <Label className="text-[12px] font-black text-gray-400 uppercase tracking-widest">Visual Output</Label>
            </div>
            <div className={`border-2 border-dashed rounded-3xl p-4 text-center transition-all relative aspect-square flex flex-col items-center justify-center bg-gray-50/50 group overflow-hidden ${error && !isGenerating ? 'border-amber-200' : 'border-gray-200 hover:border-purple-200 hover:bg-purple-50/10'}`}>
              {isGenerating ? (
                <div className="flex flex-col items-center gap-5 animate-pulse">
                  <div className="w-24 h-24 bg-purple-100 rounded-3xl flex items-center justify-center shadow-lg shadow-purple-200/50">
                    <Sparkles className="w-12 h-12 text-purple-600 animate-bounce" />
                  </div>
                  <p className="text-lg font-black text-purple-700 tracking-tight">AI is creating...</p>
                </div>
              ) : previewUrl ? (
                <div className="relative w-full h-full">
                    <img src={previewUrl} alt="Preview" className="w-full h-full rounded-2xl shadow-2xl object-contain bg-gray-900" />
                    <button 
                        type="button" 
                        onClick={() => { setImageFile(null); setPreviewUrl(null); }}
                        className="absolute -top-3 -right-3 bg-white text-gray-900 rounded-full p-2.5 shadow-xl hover:bg-red-50 hover:text-red-600 transition-all border border-gray-100"
                    >
                        <X className="w-5 h-5" />
                    </button>
                    {mode === 'ai_studio' && (
                        <div className="absolute bottom-6 left-6 bg-black/40 backdrop-blur-xl text-white px-4 py-2 rounded-full text-[11px] font-black uppercase tracking-[0.15em] flex items-center gap-2.5 shadow-xl border border-white/20">
                            <Sparkles className="w-3.5 h-3.5 text-purple-400" /> AI Generated
                        </div>
                    )}
                </div>
              ) : (
                <div className="flex flex-col items-center">
                  <div className="mx-auto h-24 w-24 text-gray-300 mb-8 flex items-center justify-center bg-white rounded-[2.5rem] shadow-sm border border-gray-100 group-hover:scale-110 group-hover:text-purple-400 transition-all duration-500">
                    {mode === 'upload' ? <Upload className="w-10 h-10" /> : <Sparkles className="w-10 h-10" />}
                  </div>
                  {mode === 'upload' ? (
                    <div className="flex flex-col items-center">
                      <label htmlFor="file-upload" className="relative cursor-pointer rounded-2xl font-black text-[12px] uppercase tracking-widest text-white bg-gray-900 hover:bg-purple-600 px-8 py-4 shadow-xl transition-all mb-4">
                        <span>Select Masterpiece</span>
                        <input id="file-upload" name="file-upload" type="file" className="sr-only" accept="image/*" onChange={handleFileChange} required />
                      </label>
                      <p className="text-[11px] text-gray-400 font-bold uppercase tracking-widest">JPG, PNG or GIF • Up to 10MB</p>
                    </div>
                  ) : (
                    <div className="space-y-1">
                        <p className="text-gray-900 font-bold text-lg">Empty Vision</p>
                        <p className="text-sm text-gray-400 font-medium">Describe your idea above to generate artwork</p>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {isArtist && (
             <div className="space-y-5 pt-8 border-t border-gray-50 bg-purple-50/30 p-6 rounded-3xl border border-purple-100/50">
               <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <DollarSign className="w-4 h-4 text-purple-600" />
                    <Label className="text-[12px] font-black text-purple-700 uppercase tracking-widest">Public Pricing</Label>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-[11px] font-black text-gray-500 uppercase tracking-widest">
                        {formData.isPriceVisible ? <span className="text-green-600 flex items-center gap-1"><Eye className="w-3 h-3" /> Visible</span> : <span className="text-gray-400 flex items-center gap-1"><EyeOff className="w-3 h-3" /> Hidden</span>}
                    </span>
                    <button 
                      type="button"
                      onClick={() => setFormData(p => ({ ...p, isPriceVisible: !p.isPriceVisible }))}
                      className={`w-12 h-6 rounded-full transition-all relative ${formData.isPriceVisible ? 'bg-purple-600' : 'bg-gray-200'}`}
                      title={formData.isPriceVisible ? "Hide Price" : "Show Price"}
                    >
                      <div className={`absolute top-1 w-4 h-4 bg-white rounded-full shadow-sm transition-all ${formData.isPriceVisible ? 'left-7' : 'left-1'}`} />
                    </button>
                  </div>
               </div>

               <div className="flex gap-3">
                  <div className="relative flex-1">
                      <DollarSign className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                      <Input 
                        id="price" 
                        name="price" 
                        type="number" 
                        value={formData.price} 
                        onChange={handleChange} 
                        placeholder="0.00" 
                        className="rounded-2xl h-14 pl-10 border-purple-100 focus:ring-purple-500 text-lg font-bold shadow-sm" 
                      />
                  </div>
                  <Button 
                    type="button"
                    variant="ghost"
                    onClick={handleSuggestPrice}
                    disabled={isSuggestingPrice || !previewUrl}
                    className="rounded-2xl h-14 px-5 border border-purple-100 bg-white hover:bg-purple-50 text-purple-600 font-bold transition-all shadow-sm"
                  >
                    {isSuggestingPrice ? <RefreshCw className="w-5 h-5 animate-spin" /> : <><Sparkles className="w-5 h-5 mr-2" /> <span className="hidden sm:inline">AI Suggest</span></>}
                  </Button>
               </div>
               <p className="text-[10px] text-purple-400 font-bold uppercase tracking-widest px-1">Regestra analyzes your artwork to suggest a fair market price. Display is public by default.</p>
             </div>
          )}

          <div className="space-y-6 pt-8 border-t border-gray-50">
            <div className="space-y-2">
              <Label htmlFor="title" className="text-[12px] font-black text-gray-400 uppercase tracking-widest ml-1">Artwork Title</Label>
              <Input id="title" name="title" value={formData.title} onChange={handleChange} required placeholder="Name your vision" className="rounded-xl h-12 shadow-sm border-gray-100 focus:ring-purple-500 text-[15px]" />
            </div>

            {!isArtist && (
                 <div className="space-y-2">
                    <Label htmlFor="artistName" className="text-[12px] font-black text-gray-400 uppercase tracking-widest ml-1">Original Creator</Label>
                    <Input id="artistName" name="artistName" value={formData.artistName} onChange={handleChange} required placeholder="Artist's name" className="rounded-xl h-12 shadow-sm border-gray-100 focus:ring-purple-500 text-[15px]" />
                </div>
            )}
            
            <div className="space-y-2">
                <Label htmlFor="description" className="text-[12px] font-black text-gray-400 uppercase tracking-widest ml-1">The Story</Label>
                <Textarea id="description" name="description" value={formData.description} onChange={handleChange} rows={4} placeholder={isArtist ? "What's the meaning behind this piece?" : "What draws you to this artwork?"} className="rounded-2xl shadow-sm border-gray-100 focus:ring-purple-500 text-[15px] leading-relaxed" />
            </div>

            {isArtist && (
                <div className="space-y-2">
                  <Label htmlFor="tags" className="text-[12px] font-black text-gray-400 uppercase tracking-widest ml-1">Discovery Tags</Label>
                  <Input id="tags" name="tags" value={formData.tags} onChange={handleChange} placeholder="e.g. abstract, oil, nature" className="rounded-xl h-12 shadow-sm border-gray-100 focus:ring-purple-500 text-[15px]" />
                  <p className="text-[10px] text-gray-400 font-black uppercase tracking-[0.2em] px-1 mt-2">Separate tags with commas</p>
                </div>
            )}
          </div>

          <div className="pt-10 flex flex-col-reverse sm:flex-row items-center justify-between gap-4 sm:gap-6">
             <Button 
                type="button" 
                variant="ghost" 
                onClick={() => navigate(-1)} 
                disabled={loading} 
                className="w-full sm:w-auto rounded-2xl px-8 h-14 text-sm font-bold text-gray-400 hover:text-gray-900 hover:bg-gray-100 transition-colors"
             >
                Discard Draft
             </Button>
             <Button 
                type="submit" 
                size="xl"
                className="rounded-2xl shadow-2xl shadow-purple-200 w-full sm:flex-1 sm:max-w-[320px] h-14 font-black uppercase tracking-widest text-[13px]"
                disabled={loading || !imageFile || !formData.title || (!isArtist && !formData.artistName)}
             >
                {loading ? (
                    <><Loader2 className="w-5 h-5 mr-3 animate-spin" /> Publishing...</> 
                ) : isArtist ? (
                    <><Upload className="w-5 h-5 mr-3" /> Share to Gallery</>
                ) : (
                    <><Bookmark className="w-5 h-5 mr-3" /> Add to Collection</>
                )}
             </Button>
          </div>
        </form>
      </div>
    </div>
    {showApiKeyModal && <ApiKeyModal onClose={() => setShowApiKeyModal(false)} />}
    </>
  );
}
