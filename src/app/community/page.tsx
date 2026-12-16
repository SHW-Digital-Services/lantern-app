'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import type { User } from '@supabase/supabase-js';
import {
  Flame,
  MapPin,
  Users,
  Calendar,
  Sparkles,
  Compass,
  HeartHandshake,
  Plus,
  Send,
  ShieldCheck,
  CheckCircle2,
  X,
  Navigation,
  Globe,
  LogIn,
  LogOut,
  CalendarDays,
  Star,
} from 'lucide-react';

type Tab = 'porch' | 'newcomers' | 'spaces' | 'my-plans';
type LaunchCityId = 'manchester' | 'london' | 'bristol' | 'southampton' | 'edinburgh' | 'dublin' | 'llangollen';

type LaunchCity = {
  id: LaunchCityId;
  name: string;
  lat: number;
  lng: number;
  radiusKm: number;
  neighborhoods: string[];
};

const LAUNCH_CITIES: LaunchCity[] = [
  {
    id: 'manchester',
    name: 'Manchester',
    lat: 53.4808,
    lng: -2.2426,
    radiusKm: 25,
    neighborhoods: ['Northern Quarter', 'Ancoats', 'Salford Quays', 'Salford / Peel Park', 'Chorlton / Didsbury'],
  },
  {
    id: 'london',
    name: 'London',
    lat: 51.5072,
    lng: -0.1276,
    radiusKm: 35,
    neighborhoods: ['Soho', 'Hackney / Dalston', 'Vauxhall', 'Brixton', 'Camden'],
  },
  {
    id: 'bristol',
    name: 'Bristol',
    lat: 51.4545,
    lng: -2.5879,
    radiusKm: 20,
    neighborhoods: ['Old Market', 'Clifton', 'Stokes Croft', 'Harbourside', 'Southville'],
  },
  {
    id: 'southampton',
    name: 'Southampton',
    lat: 50.9097,
    lng: -1.4044,
    radiusKm: 18,
    neighborhoods: ['Bedford Place', 'Cultural Quarter', 'Ocean Village', 'Portswood', 'Highfield'],
  },
  {
    id: 'edinburgh',
    name: 'Edinburgh',
    lat: 55.9533,
    lng: -3.1883,
    radiusKm: 20,
    neighborhoods: ['Old Town', 'New Town', 'Leith', 'Bruntsfield', 'Stockbridge'],
  },
  {
    id: 'dublin',
    name: 'Dublin',
    lat: 53.3498,
    lng: -6.2603,
    radiusKm: 20,
    neighborhoods: ['Smithfield', 'Stoneybatter', 'Portobello', 'Ranelagh', 'Grand Canal Dock'],
  },
  {
    id: 'llangollen',
    name: 'Llangollen',
    lat: 52.9706,
    lng: -3.1716,
    radiusKm: 12,
    neighborhoods: ['Town Centre', 'Bridge Street', 'Abbey Road', 'Riverside', 'Llantysilio'],
  },
];

type Plan = {
  id: string;
  city_id: LaunchCityId;
  title: string;
  host_name: string;
  host_pronouns: string;
  is_ambassador: boolean;
  neighborhood: string;
  exact_meeting_spot: string;
  starts_at_label: string;
  max_spots: number;
  is_sober_friendly: boolean;
  plan_type: 'micro_meetup' | 'walk_in_buddy';
  accessibility_note: string;
  host_id: string;
  moderation_status: 'pending' | 'approved' | 'rejected';
  ticket_price_pence: number | null;
  host_cancelled_at: string | null;
  attendee_count?: number;
};

type VibeCheckPlan = Pick<Plan, 'id' | 'title' | 'city_id' | 'starts_at_label'>;

type SafeSpace = {
  id: string;
  city_id: LaunchCityId;
  name: string;
  neighborhood: string;
  category: string;
  safety_tags: string[];
  vouch_count: number;
  is_verified_partner: boolean;
  description: string;
};

type ChatMessage = {
  id: string;
  sender_name: string;
  sender_id: string | null;
  content: string;
};

type SavedDiscoveryPreferences = { soberFriendly: boolean; walkInBuddy: boolean; stepFree: boolean };

function calendarStartFromLabel(label: string): Date | null {
  const source = label.trim();
  const time = source.match(/\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/i);
  if (!time) return null;
  const now = new Date();
  const normalized = source.toLowerCase();
  const weekdayNames = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
  let day = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (normalized.includes('tomorrow')) day.setDate(day.getDate() + 1);
  else if (!normalized.includes('today') && !normalized.includes('tonight')) {
    const namedDay = weekdayNames.findIndex((name) => normalized.startsWith(name));
    if (namedDay >= 0) {
      const offset = (namedDay - day.getDay() + 7) % 7 || 7;
      day.setDate(day.getDate() + offset);
    } else {
      const explicitDate = source.match(/\b(\d{4})-(\d{2})-(\d{2})\b/);
      if (!explicitDate) return null;
      day = new Date(Number(explicitDate[1]), Number(explicitDate[2]) - 1, Number(explicitDate[3]));
    }
  }
  let hour = Number(time[1]) % 12;
  if (time[3].toLowerCase() === 'pm') hour += 12;
  day.setHours(hour, Number(time[2] ?? 0), 0, 0);
  return day;
}

function escapeCalendarText(value: string) {
  return value.replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/,/g, '\\,').replace(/;/g, '\\;');
}

const FILTERS = [
  { id: 'all', label: 'All Plans' },
  { id: 'today', label: 'Today' },
  { id: 'weekend', label: 'This Weekend' },
  { id: 'sober', label: 'Sober-Friendly' },
  { id: 'buddy', label: 'Walk-In Buddies' },
];

function getDistanceKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

export default function LanternApp() {
  // Auth State
  const [user, setUser] = useState<User | null>(null);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [authError, setAuthError] = useState('');

  // Location Gate State
  const [locationStatus, setLocationStatus] = useState<'checking' | 'supported' | 'unsupported' | 'denied'>('checking');
  const [currentCity, setCurrentCity] = useState<LaunchCity | null>(null);
  const [waitlistEmail, setWaitlistEmail] = useState('');
  const [waitlistSubmitted, setWaitlistSubmitted] = useState(false);

  // App Data State (Backed by Supabase)
  const [activeTab, setActiveTab] = useState<Tab>('porch');
  const [activeFilter, setActiveFilter] = useState('all');
  const [plans, setPlans] = useState<Plan[]>([]);
  const [hostedPlans, setHostedPlans] = useState<Plan[]>([]);
  const [joinedIds, setJoinedIds] = useState<string[]>([]);
  const [spaces, setSpaces] = useState<SafeSpace[]>([]);
  const [cohortMessages, setCohortMessages] = useState<ChatMessage[]>([]);
  const [loadingData, setLoadingData] = useState(false);

  // Host a Plan Modal State
  const [isHostModalOpen, setIsHostModalOpen] = useState(false);
  const [isSupporterPromptOpen, setIsSupporterPromptOpen] = useState(false);
  const [planType, setPlanType] = useState<'micro_meetup' | 'walk_in_buddy'>('micro_meetup');
  const [title, setTitle] = useState('');
  const [neighborhood, setNeighborhood] = useState('');
  const [exactSpot, setExactSpot] = useState('');
  const [startsAtLabel, setStartsAtLabel] = useState('Tomorrow, 6:00 PM');
  const [maxSpots, setMaxSpots] = useState(6);
  const [isSoberFriendly, setIsSoberFriendly] = useState(true);
  const [accessibilityNote, setAccessibilityNote] = useState('Step-free access • Beginner friendly');
  const [editingPlanId, setEditingPlanId] = useState<string | null>(null);
  const [planCityId, setPlanCityId] = useState<LaunchCityId | null>(null);
  const [ticketPricePounds, setTicketPricePounds] = useState('');
  const [hostPlanMessage, setHostPlanMessage] = useState('');
  const [hostPlanBusyId, setHostPlanBusyId] = useState<string | null>(null);
  const [isSubmittingPlan, setIsSubmittingPlan] = useState(false);
  const [checkoutPlanId, setCheckoutPlanId] = useState<string | null>(null);

  const [chatInput, setChatInput] = useState('');
  const [spaceFilter, setSpaceFilter] = useState<string>('All');
  const [vouchedIds, setVouchedIds] = useState<string[]>([]);
  const [vibeCheckPath, setVibeCheckPath] = useState<'rating' | 'report' | null>(null);
  const [vibeCheckDone, setVibeCheckDone] = useState(false);
  const [vibeCheckPlans, setVibeCheckPlans] = useState<VibeCheckPlan[]>([]);
  const [vibeCheckPlanId, setVibeCheckPlanId] = useState('');
  const [vibeCheckRating, setVibeCheckRating] = useState(0);
  const [vibeCheckDetails, setVibeCheckDetails] = useState('');
  const [vibeCheckMessage, setVibeCheckMessage] = useState('');
  const [vibeCheckError, setVibeCheckError] = useState('');
  const [isLoadingVibeCheckPlans, setIsLoadingVibeCheckPlans] = useState(false);
  const [isSubmittingVibeCheck, setIsSubmittingVibeCheck] = useState(false);
  const [isSupporter, setIsSupporter] = useState(false);
  const [canHostPremiumPlans, setCanHostPremiumPlans] = useState(false);
  const [savedDiscoveryPreferences, setSavedDiscoveryPreferences] = useState<SavedDiscoveryPreferences>({ soberFriendly: false, walkInBuddy: false, stepFree: false });
  const [calendarMessage, setCalendarMessage] = useState('');
  const [planSubmissionMessage, setPlanSubmissionMessage] = useState('');

  // 1. Listen for Supabase Auth Session
  useEffect(() => {
    if (!isSupabaseConfigured) return;

    let alive = true;
    supabase.auth.getUser().then(({ data: { user: currentUser } }) => {
      if (alive) setUser(currentUser);
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null);
    });

    return () => {
      alive = false;
      subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!user) {
      setIsSupporter(false);
      setCanHostPremiumPlans(false);
      setSavedDiscoveryPreferences({ soberFriendly: false, walkInBuddy: false, stepFree: false });
      return;
    }
    let alive = true;
    void (async () => {
      const [{ data: membership }, { data: saved }] = await Promise.all([
        supabase.from('supporter_memberships').select('status,current_period_end').eq('user_id', user.id).maybeSingle(),
        supabase.from('user_preferences').select('preferences').eq('user_id', user.id).maybeSingle(),
      ]);
      if (!alive) return;
      const supporter = Boolean(membership && ['active', 'trialing'].includes(membership.status) && new Date(membership.current_period_end) > new Date());
      setIsSupporter(supporter);
      let serverCanHostPremiumPlans = false;
      try {
        const response = await fetch('/api/community/plans', { cache: 'no-store' });
        if (!response.ok) throw new Error('Could not verify CRM plan-hosting access.');
        const result = await response.json() as { canHostPremiumPlans?: boolean };
        serverCanHostPremiumPlans = result.canHostPremiumPlans === true;
      } catch (error) {
        console.error('Could not verify CRM plan-hosting access.', error);
      }
      if (!alive) return;
      setCanHostPremiumPlans(supporter || serverCanHostPremiumPlans);
      if (supporter && saved?.preferences) setSavedDiscoveryPreferences(saved.preferences as SavedDiscoveryPreferences);
    })();
    return () => { alive = false; };
  }, [user]);

  useEffect(() => {
    if (!isSupabaseConfigured) return;

    const timer = window.setTimeout(() => {
      const params = new URLSearchParams(window.location.search);
      if (params.get('auth') === 'link-expired') {
        setIsAuthModalOpen(true);
        setAuthError('That email link has expired or was already used. Request a fresh one to continue.');
        window.history.replaceState({}, '', window.location.pathname);
      } else if (params.get('ticket') === 'success') {
        setPlanSubmissionMessage('Checkout completed. Your place will appear in My Plans after Stripe confirms the payment; refresh if it takes a moment.');
        window.history.replaceState({}, '', window.location.pathname);
      } else if (params.get('ticket') === 'cancelled') {
        setPlanSubmissionMessage('Ticket checkout was cancelled. No place has been reserved.');
        window.history.replaceState({}, '', window.location.pathname);
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  // 2. Geolocation Check on Mount
  const detectUserLocation = () => {
    setLocationStatus('checking');
    if (!navigator.geolocation) {
      setLocationStatus('denied');
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (position) => {
        const { latitude, longitude } = position.coords;
        const matchedCity = LAUNCH_CITIES.find(
          (city) => getDistanceKm(latitude, longitude, city.lat, city.lng) <= city.radiusKm
        );
        if (matchedCity) {
          setCurrentCity(matchedCity);
          setNeighborhood(matchedCity.neighborhoods[0]);
          setLocationStatus('supported');
        } else {
          setLocationStatus('unsupported');
        }
      },
      () => setLocationStatus('denied'),
      { timeout: 8000 }
    );
  };

  useEffect(() => {
    if (!isSupabaseConfigured) return;

    const timer = window.setTimeout(detectUserLocation, 0);
    return () => window.clearTimeout(timer);
  }, []);

  // 3. Load Live Plans, Safe Spaces, RSVPs & Realtime Chat for Current City
  useEffect(() => {
    if (!isSupabaseConfigured || !currentCity) return;

    const loadCityData = async () => {
      setLoadingData(true);

      const [plansResult, countsResult, attendeesResult, hostedResult] = await Promise.all([
        supabase.from('plans').select('*').eq('city_id', currentCity.id)
          .eq('moderation_status', 'approved').is('host_cancelled_at', null)
          .order('created_at', { ascending: false }),
        supabase.from('plan_attendee_counts').select('plan_id,attendee_count'),
        supabase.from('plan_attendees').select('plan_id,user_id'),
        user
          ? supabase.from('plans').select('*').eq('host_id', user.id).order('created_at', { ascending: false })
          : Promise.resolve({ data: [], error: null }),
      ]);

      if (plansResult.data) {
        const enriched = plansResult.data.map((p) => {
          const count = countsResult.data?.find((a) => a.plan_id === p.id)?.attendee_count ?? 0;
          return { ...p, attendee_count: count + 1 };
        });
        setPlans(enriched);
      }

      if (hostedResult.error) {
        setHostedPlans([]);
        if (user) setHostPlanMessage('Could not load your hosted plans. Please check the plan-management migration and refresh.');
      } else {
        setHostedPlans(hostedResult.data ?? []);
      }
      if (user && attendeesResult.data) {
        setJoinedIds(attendeesResult.data.filter((a) => a.user_id === user.id).map((a) => a.plan_id));
      } else {
        setJoinedIds([]);
      }

      // Fetch Safe Spaces
      const { data: spacesData } = await supabase
        .from('safe_spaces')
        .select('*')
        .eq('city_id', currentCity.id);
      if (spacesData) setSpaces(spacesData);

      // Fetch Cohort Messages
      const { data: msgData } = await supabase
        .from('messages')
        .select('*')
        .eq('room_type', 'cohort')
        .eq('room_id', currentCity.id)
        .order('created_at', { ascending: true });
      if (msgData) setCohortMessages(msgData);

      setLoadingData(false);
    };

    loadCityData();

    // Subscribe to Realtime Messages for this city's cohort
    const channel = supabase
      .channel(`cohort-${currentCity.id}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'messages',
          filter: `room_id=eq.${currentCity.id}`,
        },
        (payload) => {
          setCohortMessages((prev) => [...prev, payload.new as ChatMessage]);
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [currentCity, user]);

  const selectCityManually = (city: LaunchCity) => {
    setCurrentCity(city);
    setNeighborhood(city.neighborhoods[0]);
    setLocationStatus('supported');
  };

  if (!isSupabaseConfigured) {
    return (
      <main className="min-h-screen bg-[#E8F0DB]/50 text-[#183A1D] flex items-center justify-center p-6">
        <section className="max-w-lg w-full bg-white rounded-3xl p-8 border border-[#183A1D]/15 shadow-sm text-center space-y-5">
          <div className="w-14 h-14 rounded-full bg-[#183A1D] flex items-center justify-center text-[#F59E0B] mx-auto shadow-sm">
            <Flame className="w-7 h-7 fill-[#F59E0B]" />
          </div>
          <div className="space-y-2">
            <p className="text-[11px] font-semibold uppercase tracking-widest text-[#608D1C]">One last thing</p>
            <h1 className="text-2xl font-serif font-bold">Lantern is almost ready</h1>
            <p className="text-sm text-[#183A1D]/75 leading-relaxed">
              The community needs a Supabase connection. Add <code>NEXT_PUBLIC_SUPABASE_URL</code> and <code>NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY</code> (or <code>NEXT_PUBLIC_SUPABASE_ANON_KEY</code>) to this deployment&apos;s build environment, then redeploy.
            </p>
          </div>
          <Link href="/" className="inline-flex items-center justify-center bg-[#183A1D] hover:bg-[#2A721D] text-white text-sm font-semibold px-5 py-3 rounded-full transition">
            Back to the Lantern homepage
          </Link>
        </section>
      </main>
    );
  }

  // CHECKING LOCATION VIEW
  if (locationStatus === 'checking') {
    return (
      <div className="min-h-screen bg-[#E8F0DB]/50 text-[#183A1D] flex flex-col items-center justify-center p-6 text-center">
        <div className="w-14 h-14 rounded-full bg-[#183A1D] flex items-center justify-center text-[#F59E0B] shadow-md mb-4 animate-pulse">
          <Flame className="w-7 h-7 fill-[#F59E0B]" />
        </div>
        <h1 className="text-2xl font-serif font-bold text-[#183A1D]">Lantern</h1>
        <p className="text-sm text-[#183A1D]/75 mt-2 max-w-xs">
          Checking your location to connect you with your local Lantern community...
        </p>
      </div>
    );
  }

  // UNSUPPORTED / DENIED LOCATION VIEW
  if (locationStatus === 'unsupported' || locationStatus === 'denied' || !currentCity) {
    return (
      <div className="min-h-screen bg-[#E8F0DB]/50 text-[#183A1D] flex flex-col items-center justify-center p-6">
        <div className="max-w-md w-full bg-white rounded-3xl p-6 border border-[#183A1D]/15 shadow-sm text-center space-y-5">
          <div className="w-14 h-14 rounded-full bg-[#183A1D] flex items-center justify-center text-[#F59E0B] mx-auto shadow-sm">
            <Flame className="w-7 h-7 fill-[#F59E0B]" />
          </div>

          <div className="space-y-2">
            <h1 className="text-2xl font-serif font-bold text-[#183A1D]">
              {locationStatus === 'denied'
                ? 'Where are you joining from?'
                : 'Lantern isn’t available in your area right now'}
            </h1>
            <p className="text-xs text-[#183A1D]/75 leading-relaxed">
              {locationStatus === 'denied'
                ? `We couldn’t access your device location. Lantern is currently live in ${LAUNCH_CITIES.length} cities and towns across the UK and Ireland—pick yours below or retry location access.`
                : `We’re launching hyper-locally to keep meetups active. Right now, Lantern is live in ${LAUNCH_CITIES.map((city) => city.name).join(', ')}.`}
            </p>
          </div>

          {locationStatus === 'denied' && (
            <button
              onClick={detectUserLocation}
              className="w-full inline-flex items-center justify-center gap-2 bg-[#2A721D] hover:bg-[#183A1D] text-white text-xs font-semibold py-2.5 rounded-full transition"
            >
              <Navigation className="w-3.5 h-3.5" />
              Try Detecting My Location Again
            </button>
          )}

          {locationStatus === 'unsupported' && (
            <div className="bg-[#E8F0DB]/60 rounded-2xl p-4 text-left space-y-2.5">
              <p className="text-xs font-semibold text-[#183A1D]">Want Lantern in your city next?</p>
              {!waitlistSubmitted ? (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (waitlistEmail.trim()) setWaitlistSubmitted(true);
                  }}
                  className="flex gap-2"
                >
                  <input
                    type="email"
                    required
                    value={waitlistEmail}
                    onChange={(e) => setWaitlistEmail(e.target.value)}
                    placeholder="Enter your email..."
                    className="flex-1 text-xs bg-white rounded-full px-3.5 py-2 border border-[#183A1D]/15 focus:outline-none focus:border-[#2A721D]"
                  />
                  <button
                    type="submit"
                    className="bg-[#183A1D] text-[#F59E0B] text-xs font-semibold px-4 py-2 rounded-full"
                  >
                    Notify Me
                  </button>
                </form>
              ) : (
                <p className="text-xs text-[#2A721D] font-medium">
                  You’re on the list! We’ll let you know as soon as we expand to your area.
                </p>
              )}
            </div>
          )}

          <div className="pt-2 border-t border-[#183A1D]/10 space-y-2.5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#183A1D]/60 flex items-center justify-center gap-1">
              <Globe className="w-3.5 h-3.5 text-[#608D1C]" />
              {locationStatus === 'denied' ? 'Or choose your active city:' : 'Visiting or moving to a launch city?'}
            </p>
            <div className="flex flex-wrap justify-center gap-2">
              {LAUNCH_CITIES.map((city) => (
                <button
                  key={city.id}
                  onClick={() => selectCityManually(city)}
                  className="text-xs font-medium px-3 py-1.5 rounded-full bg-[#E8F0DB] hover:bg-[#183A1D] hover:text-[#E8F0DB] text-[#183A1D] transition"
                >
                  {city.name}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Toggle RSVP in Supabase
  const toggleJoin = async (planId: string) => {
    if (!user) {
      setIsAuthModalOpen(true);
      return;
    }

    const isCurrentlyJoined = joinedIds.includes(planId);
    if (isCurrentlyJoined) {
      const { error } = await supabase.from('plan_attendees').delete().match({ plan_id: planId, user_id: user.id });
      if (error) {
        setPlanSubmissionMessage('We could not release your spot. Please try again.');
        return;
      }
      setJoinedIds((prev) => prev.filter((id) => id !== planId));
      setPlans((prev) =>
        prev.map((p) => (p.id === planId ? { ...p, attendee_count: Math.max(1, (p.attendee_count || 1) - 1) } : p))
      );
    } else {
      const { error } = await supabase.from('plan_attendees').insert({ plan_id: planId, user_id: user.id });
      if (error) {
        setPlanSubmissionMessage(error.message.includes('full')
          ? 'This plan has just filled up. Please choose another one.'
          : 'We could not reserve your spot. Please try again.');
        return;
      }
      setJoinedIds((prev) => [...prev, planId]);
      setPlans((prev) =>
        prev.map((p) => (p.id === planId ? { ...p, attendee_count: (p.attendee_count || 1) + 1 } : p))
      );
    }
  };

  const openHostModalWithDefaults = (
    presetNeighborhood?: string,
    presetExactSpot?: string,
    requestedPlanType: 'micro_meetup' | 'walk_in_buddy' = 'micro_meetup'
  ) => {
    if (!user) {
      setIsAuthModalOpen(true);
      return;
    }
    if (!canHostPremiumPlans && requestedPlanType !== 'walk_in_buddy') {
      setIsSupporterPromptOpen(true);
      return;
    }
    setEditingPlanId(null);
    setPlanCityId(currentCity.id);
    setPlanType(requestedPlanType);
    setTitle('');
    setExactSpot(presetExactSpot ?? '');
    setStartsAtLabel('Tomorrow, 6:00 PM');
    setMaxSpots(6);
    setIsSoberFriendly(true);
    setAccessibilityNote('Step-free access • Beginner friendly');
    setTicketPricePounds('');
    setHostPlanMessage('');
    setPlanSubmissionMessage('');
    setNeighborhood(presetNeighborhood || currentCity.neighborhoods[0]);
    setIsHostModalOpen(true);
  };

  const openHostedPlanForEdit = (plan: Plan) => {
    if (!canHostPremiumPlans && (plan.plan_type !== 'walk_in_buddy' || plan.ticket_price_pence !== null)) {
      setIsSupporterPromptOpen(true);
      return;
    }
    setEditingPlanId(plan.id);
    setPlanCityId(plan.city_id);
    setPlanType(plan.plan_type);
    setTitle(plan.title);
    setNeighborhood(plan.neighborhood);
    setExactSpot(plan.exact_meeting_spot);
    setStartsAtLabel(plan.starts_at_label);
    setMaxSpots(plan.max_spots);
    setIsSoberFriendly(plan.is_sober_friendly);
    setAccessibilityNote(plan.accessibility_note);
    setTicketPricePounds(plan.ticket_price_pence ? (plan.ticket_price_pence / 100).toFixed(2) : '');
    setHostPlanMessage('');
    setIsHostModalOpen(true);
  };

  const handlePlanSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      setIsHostModalOpen(false);
      setIsAuthModalOpen(true);
      return;
    }
    if (!title.trim() || !exactSpot.trim()) return;

    const pounds = ticketPricePounds.trim() ? Number(ticketPricePounds) : 0;
    const pence = Math.round(pounds * 100);
    if (!Number.isFinite(pounds) || pounds < 0 || Math.abs(pounds * 100 - pence) > 1e-8 || (pence > 0 && pence < 30) || pence > 1_000_000) {
      setHostPlanMessage('Set a ticket price between £0.30 and £10,000, with no more than two decimal places.');
      return;
    }
    if (!canHostPremiumPlans && (planType !== 'walk_in_buddy' || pence > 0)) {
      setIsHostModalOpen(false);
      setIsSupporterPromptOpen(true);
      return;
    }

    setIsSubmittingPlan(true);
    setHostPlanMessage('');
    try {
      if (editingPlanId) {
        const response = await fetch('/api/community/plans', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'update',
            id: editingPlanId,
            title: title.trim(),
            cityId: planCityId ?? currentCity.id,
            planType,
            neighborhood: neighborhood || currentCity.neighborhoods[0],
            exactSpot: exactSpot.trim(),
            startsAtLabel: startsAtLabel.trim() || 'This Week',
            maxSpots,
            isSoberFriendly,
            accessibilityNote: accessibilityNote.trim() || 'Welcoming & low-pressure',
            ticketPricePence: pence > 0 ? pence : null,
          }),
        });
        const result = await response.json() as { error?: string; plan?: Plan };
        if (!response.ok || !result.plan) throw new Error(result.error ?? 'Could not update this plan.');
        const updatedPlan = result.plan;
        setHostedPlans((previous) => previous.map((plan) => plan.id === updatedPlan.id ? updatedPlan : plan));
        setHostPlanMessage('Your edits have been sent to staff for approval. The plan will stay hidden until it is approved again.');
      } else {
        const response = await fetch('/api/community/plans', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'create',
            title: title.trim(),
            cityId: planCityId ?? currentCity.id,
            planType,
            neighborhood: neighborhood || currentCity.neighborhoods[0],
            exactSpot: exactSpot.trim(),
            startsAtLabel: startsAtLabel.trim() || 'This Week',
            maxSpots,
            isSoberFriendly,
            accessibilityNote: accessibilityNote.trim() || 'Welcoming & low-pressure',
            ticketPricePence: pence > 0 ? pence : null,
          }),
        });
        const result = await response.json() as { error?: string; plan?: Plan };
        if (!response.ok || !result.plan) throw new Error(result.error ?? 'Could not submit this plan.');
        const createdPlan = result.plan;
        setHostedPlans((previous) => [createdPlan, ...previous]);
        setHostPlanMessage('');
        setPlanSubmissionMessage('Your plan has been sent to the Lantern team for review. It will appear in the community after approval.');
        setActiveTab('porch');
      }
      setIsHostModalOpen(false);
    } catch (error) {
      setHostPlanMessage(error instanceof Error ? error.message : 'Could not save your plan. Please try again.');
    } finally {
      setIsSubmittingPlan(false);
    }
  };

  const cancelHostedPlan = async (plan: Plan) => {
    if (!window.confirm(`Cancel “${plan.title}”? It will be removed from discovery. Paid tickets will be refunded automatically where possible.`)) return;
    setHostPlanBusyId(plan.id);
    setHostPlanMessage('');
    try {
      const response = await fetch('/api/community/plans', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'cancel', id: plan.id }),
      });
      const result = await response.json() as { error?: string; refundsNeedAttention?: boolean };
      if (!response.ok) throw new Error(result.error ?? 'Could not cancel this plan.');
      const now = new Date().toISOString();
      setHostedPlans((previous) => previous.map((item) => item.id === plan.id
        ? { ...item, host_cancelled_at: item.host_cancelled_at ?? now, moderation_status: 'pending' }
        : item));
      setPlans((previous) => previous.filter((item) => item.id !== plan.id));
      setHostPlanMessage(result.refundsNeedAttention
        ? 'The plan is cancelled and hidden. Some ticket refunds need staff follow-up; please contact the Lantern team.'
        : 'The plan is cancelled and hidden. Any active paid ticket checkouts were stopped and paid tickets refunded.');
    } catch (error) {
      setHostPlanMessage(error instanceof Error ? error.message : 'Could not cancel this plan. Please try again.');
    } finally {
      setHostPlanBusyId(null);
    }
  };

  const handleTicketCheckout = async (planId: string) => {
    if (!user) {
      setIsAuthModalOpen(true);
      return;
    }
    setCheckoutPlanId(planId);
    setPlanSubmissionMessage('');
    try {
      const response = await fetch('/api/plans/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ planId }),
      });
      const result = await response.json() as { error?: string; url?: string };
      if (!response.ok || !result.url) throw new Error(result.error ?? 'Could not open ticket checkout.');
      window.location.assign(result.url);
    } catch (error) {
      setPlanSubmissionMessage(error instanceof Error ? error.message : 'Ticket checkout is unavailable right now.');
      setCheckoutPlanId(null);
    }
  };

  const handleSendCohortMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      setIsAuthModalOpen(true);
      return;
    }
    if (!chatInput.trim()) return;

    const senderName = user.user_metadata?.display_name || user.email?.split('@')[0] || 'Member';
    const content = chatInput.trim();
    setChatInput('');

    await supabase.from('messages').insert({
      room_type: 'cohort',
      room_id: currentCity.id,
      sender_name: senderName,
      sender_id: user.id,
      content,
    });
  };

  const handleVouchSpace = async (space: SafeSpace) => {
    if (!user) {
      setIsAuthModalOpen(true);
      return;
    }
    if (vouchedIds.includes(space.id)) return;
    setVouchedIds((prev) => [...prev, space.id]);
    setSpaces((prev) =>
      prev.map((s) => (s.id === space.id ? { ...s, vouch_count: s.vouch_count + 1 } : s))
    );
    const { error } = await supabase
      .from('safe_spaces')
      .update({ vouch_count: space.vouch_count + 1 })
      .eq('id', space.id);
    if (error) {
      setVouchedIds((prev) => prev.filter((id) => id !== space.id));
      setSpaces((prev) => prev.map((item) => item.id === space.id ? { ...item, vouch_count: space.vouch_count } : item));
      window.alert('We couldn’t save your vouch. Please try again.');
    }
  };

  const filteredPlans = plans.filter((plan) => {
    if (activeFilter === 'today' && !(plan.starts_at_label.toLowerCase().includes('tonight') || plan.starts_at_label.toLowerCase().includes('today'))) return false;
    if (activeFilter === 'weekend' && !(plan.starts_at_label.startsWith('Sat') || plan.starts_at_label.startsWith('Sun'))) return false;
    if (activeFilter === 'sober' && !plan.is_sober_friendly) return false;
    if (activeFilter === 'buddy' && plan.plan_type !== 'walk_in_buddy') return false;
    if (isSupporter && savedDiscoveryPreferences.soberFriendly && !plan.is_sober_friendly) return false;
    if (isSupporter && savedDiscoveryPreferences.walkInBuddy && plan.plan_type !== 'walk_in_buddy') return false;
    if (isSupporter && savedDiscoveryPreferences.stepFree && !/step-free/i.test(plan.accessibility_note)) return false;
    return true;
  });

  const addPlanToCalendar = (plan: Plan) => {
    const start = calendarStartFromLabel(plan.starts_at_label);
    if (!start) {
      setCalendarMessage(`We couldn’t read “${plan.starts_at_label}” as a calendar time. Ask the host to add a clear weekday or date and time.`);
      return;
    }
    const end = new Date(start.getTime() + 60 * 60 * 1000);
    const toUtc = (date: Date) => date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
    const calendar = [
      'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Lantern//Community//EN', 'BEGIN:VEVENT',
      `UID:${plan.id}@lantern-lgbtq.online`, `DTSTAMP:${toUtc(new Date())}`, `DTSTART:${toUtc(start)}`, `DTEND:${toUtc(end)}`,
      `SUMMARY:${escapeCalendarText(`Lantern: ${plan.title}`)}`,
      `DESCRIPTION:${escapeCalendarText(`Hosted by ${plan.host_name}. Meeting area: ${plan.neighborhood}. Exact meeting details stay in Lantern.`)}`,
      `LOCATION:${escapeCalendarText(plan.neighborhood)}`, 'END:VEVENT', 'END:VCALENDAR',
    ].join('\r\n');
    const href = URL.createObjectURL(new Blob([calendar], { type: 'text/calendar;charset=utf-8' }));
    const anchor = document.createElement('a');
    anchor.href = href;
    anchor.download = `lantern-${plan.id}.ics`;
    anchor.click();
    URL.revokeObjectURL(href);
    setCalendarMessage('Calendar file saved. It contains the neighbourhood only; check Lantern for the exact meeting details.');
  };

  const myJoinedPlans = plans.filter((p) => joinedIds.includes(p.id));

  const startVibeCheck = async (path: 'rating' | 'report') => {
    if (!user) {
      setIsAuthModalOpen(true);
      return;
    }

    setVibeCheckPath(null);
    setVibeCheckDone(false);
    setVibeCheckMessage('');
    setVibeCheckError('');
    setIsLoadingVibeCheckPlans(true);
    try {
      const response = await fetch('/api/community/vibe-check', { cache: 'no-store' });
      const result = await response.json() as { plans?: VibeCheckPlan[]; error?: string };
      if (!response.ok) throw new Error(result.error ?? 'Could not load your meetups.');
      const availablePlans = result.plans ?? [];
      setVibeCheckPlans(availablePlans);
      if (availablePlans.length === 0) {
        setVibeCheckMessage('No meetups are available to rate or report yet. Join or host a meetup first.');
        return;
      }
      setVibeCheckPlanId(availablePlans[0].id);
      setVibeCheckRating(0);
      setVibeCheckDetails('');
      setVibeCheckPath(path);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Could not load your meetups.';
      setVibeCheckError(message);
      console.error('Could not load meetups for the Vibe Check.', error);
    } finally {
      setIsLoadingVibeCheckPlans(false);
    }
  };

  const submitVibeCheck = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!user) {
      setIsAuthModalOpen(true);
      return;
    }
    if (!vibeCheckPath || !vibeCheckPlanId) return;
    if (vibeCheckPath === 'rating' && (vibeCheckRating < 1 || vibeCheckRating > 5)) {
      setVibeCheckError('Choose a star rating from 1 to 5.');
      return;
    }
    if (vibeCheckPath === 'report' && !vibeCheckDetails.trim()) {
      setVibeCheckError('Describe what happened so Lantern staff can follow up.');
      return;
    }

    setIsSubmittingVibeCheck(true);
    setVibeCheckError('');
    setVibeCheckMessage('');
    try {
      const response = await fetch('/api/community/vibe-check', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: vibeCheckPath,
          planId: vibeCheckPlanId,
          ...(vibeCheckPath === 'rating' ? { rating: vibeCheckRating } : { details: vibeCheckDetails.trim() }),
        }),
      });
      const result = await response.json() as { error?: string };
      if (!response.ok) throw new Error(result.error ?? 'Could not submit your Vibe Check.');
      setVibeCheckDone(true);
      setVibeCheckPath(null);
      setVibeCheckMessage(vibeCheckPath === 'report'
        ? 'Your report has been sent to Lantern staff and added to the CRM support inbox.'
        : 'Thanks for sharing your rating. Your feedback helps Lantern improve.');
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Could not submit your Vibe Check.';
      setVibeCheckError(message);
      console.error('Could not submit the Vibe Check.', error);
    } finally {
      setIsSubmittingVibeCheck(false);
    }
  };

  const filteredSpaces = spaces.filter((space) => {
    if (spaceFilter === 'All') return true;
    if (spaceFilter === 'Sober') return space.safety_tags?.includes('Sober-Friendly');
    if (spaceFilter === 'Step-Free') return space.safety_tags?.includes('Step-Free Access');
    return true;
  });

  return (
    <div className="min-h-screen bg-[#E8F0DB]/45 text-[#183A1D] pb-24 font-sans">
      {/* Top Header */}
      <header className="sticky top-0 z-10 bg-[#F5F9EE]/95 backdrop-blur border-b border-[#183A1D]/15 px-4 py-3.5">
        <div className="max-w-md mx-auto flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="w-9 h-9 rounded-full bg-[#183A1D] flex items-center justify-center text-[#F59E0B] shadow-sm">
              <Flame className="w-5 h-5 fill-[#F59E0B]" />
            </div>
            <div>
              <h1 className="text-lg font-serif font-bold tracking-tight text-[#183A1D]">
                Lantern
              </h1>
              <button
                onClick={() => setLocationStatus('denied')}
                className="text-[11px] text-[#2A721D] font-medium hover:underline flex items-center gap-0.5"
              >
                <MapPin className="w-3 h-3" /> {currentCity.name}
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {!user ? (
              <button
                onClick={() => setIsAuthModalOpen(true)}
                className="inline-flex items-center gap-1 border border-[#183A1D]/20 bg-white text-[#183A1D] text-xs font-semibold px-3 py-2 rounded-full hover:bg-[#E8F0DB] transition"
              >
                <LogIn className="w-3.5 h-3.5 text-[#2A721D]" />
                Sign In
              </button>
            ) : (
              <div className="flex items-center gap-2">
                <Link href="/profile" className="text-xs font-semibold text-[#2A721D] hover:underline">Profile</Link>
                <button
                  onClick={() => supabase.auth.signOut()}
                  title="Sign out"
                  className="p-2 rounded-full border border-[#183A1D]/15 bg-white text-[#183A1D]/70 hover:text-[#183A1D]"
                >
                  <LogOut className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
            <button
              onClick={() => openHostModalWithDefaults()}
              className="inline-flex items-center gap-1 bg-[#2A721D] hover:bg-[#183A1D] text-white text-xs font-semibold px-3.5 py-2 rounded-full shadow-sm transition"
            >
              <Plus className="w-4 h-4" />
              Host Plan
            </button>
          </div>
        </div>
      </header>

      {/* TAB 1: THE PORCH */}
      {activeTab === 'porch' && (
        <main className="max-w-md mx-auto px-4 pt-5">
          <div className="mb-4">
            <h2 className="text-2xl font-serif font-semibold text-[#183A1D]">The Porch</h2>
            <p className="text-sm text-[#183A1D]/75">
              From new places to familiar faces and safe spaces.
            </p>
            {planSubmissionMessage && <p role="status" className="mt-3 rounded-xl bg-[#E8F0DB] p-3 text-xs text-[#183A1D]">{planSubmissionMessage}</p>}
          </div>

          <div className="flex gap-2 overflow-x-auto pb-3 no-scrollbar">
            {FILTERS.map((filter) => {
              const isActive = activeFilter === filter.id;
              return (
                <button
                  key={filter.id}
                  onClick={() => setActiveFilter(filter.id)}
                  className={`whitespace-nowrap px-3.5 py-1.5 rounded-full text-xs font-medium transition ${
                    isActive
                      ? 'bg-[#183A1D] text-[#E8F0DB]'
                      : 'bg-white border border-[#183A1D]/15 text-[#183A1D]/80 hover:border-[#2A721D]'
                  }`}
                >
                  {filter.label}
                </button>
              );
            })}
          </div>

          {loadingData ? (
            <p className="text-xs text-center text-[#183A1D]/60 py-8">Loading local plans...</p>
          ) : (
            <div className="space-y-4 mt-2">
              {filteredPlans.map((plan) => {
                const isJoined = joinedIds.includes(plan.id);
                const isPaidEventHost = Boolean(plan.ticket_price_pence && user?.id === plan.host_id);
                return (
                  <article
                    key={plan.id}
                    className="bg-white rounded-2xl p-4 border border-[#183A1D]/12 shadow-sm space-y-3"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      {plan.plan_type === 'walk_in_buddy' && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-[#F59E0B]/20 text-[#183A1D]">
                          <HeartHandshake className="w-3 h-3 text-[#F59E0B]" /> Walk-In Buddy
                        </span>
                      )}
                      {plan.is_sober_friendly && (
                        <span className="text-[11px] font-medium px-2.5 py-0.5 rounded-full bg-[#E8F0DB] text-[#2A721D]">
                          Sober-Friendly
                        </span>
                      )}
                      <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-[#F59E0B]/20 text-[#183A1D]">
                        {plan.ticket_price_pence ? `£${(plan.ticket_price_pence / 100).toFixed(2)} ticket` : 'Free'}
                      </span>
                    </div>

                    <div>
                      <h3 className="text-lg font-serif font-semibold text-[#183A1D] leading-snug">
                        {plan.title}
                      </h3>
                      <p className="text-xs text-[#183A1D]/70 mt-0.5">
                        Hosted by <span className="font-medium text-[#183A1D]">{plan.host_name}</span> ({plan.host_pronouns})
                        {plan.is_ambassador && (
                          <span className="ml-1.5 text-[#608D1C] font-semibold">• Lantern Ambassador</span>
                        )}
                      </p>
                    </div>

                    <div className="space-y-1.5 text-xs text-[#183A1D]/85 bg-[#E8F0DB]/60 rounded-xl p-3">
                      <div className="flex items-center gap-2">
                        <Calendar className="w-3.5 h-3.5 text-[#F59E0B]" />
                        <span>{plan.starts_at_label}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <MapPin className="w-3.5 h-3.5 text-[#2A721D]" />
                        <span>{plan.neighborhood} • Exact spot revealed 2 hrs prior</span>
                      </div>
                      <p className="text-[11px] text-[#183A1D]/65 pt-0.5">
                        {plan.accessibility_note}
                      </p>
                    </div>

                    <div className="flex items-center justify-between pt-1">
                      <div className="flex items-center gap-1.5 text-xs font-medium text-[#2A721D]">
                        <Users className="w-4 h-4" />
                        <span>
                          {plan.attendee_count || 1} of {plan.max_spots} spots filled
                        </span>
                      </div>
                      <button
                        onClick={() => plan.ticket_price_pence ? void handleTicketCheckout(plan.id) : void toggleJoin(plan.id)}
                        disabled={isPaidEventHost || checkoutPlanId === plan.id || (!isJoined && (plan.attendee_count ?? 0) >= plan.max_spots)}
                        className={`px-4 py-2 rounded-full text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-60 ${
                          isJoined
                            ? 'bg-[#183A1D] text-[#F59E0B]'
                            : 'bg-[#2A721D] hover:bg-[#183A1D] text-white'
                        }`}
                      >
                        {isJoined ? 'Spot Reserved ✓' : isPaidEventHost ? 'You’re hosting' : checkoutPlanId === plan.id ? 'Opening checkout…' : (plan.attendee_count ?? 0) >= plan.max_spots ? 'Full' : plan.ticket_price_pence ? 'Buy ticket' : 'Grab a Spot'}
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </main>
      )}

      {/* TAB 2: NEWCOMERS HUB */}
      {activeTab === 'newcomers' && (
        <main className="max-w-md mx-auto px-4 pt-5 space-y-5">
          <div>
            <h2 className="text-2xl font-serif font-semibold text-[#183A1D]">Newcomer Hub</h2>
            <p className="text-sm text-[#183A1D]/75">
              New to {currentCity.name}? Settle in with your live arrival cohort.
            </p>
          </div>

          <section className="bg-white rounded-2xl border border-[#183A1D]/12 shadow-sm overflow-hidden">
            <div className="bg-[#183A1D] text-[#E8F0DB] p-4 flex items-center justify-between">
              <div>
                <span className="text-[10px] uppercase tracking-wider text-[#F59E0B] font-semibold">
                  Live Arrival Cohort
                </span>
                <h3 className="text-base font-serif font-semibold">
                  {currentCity.name} Arrivals
                </h3>
              </div>
              <span className="text-xs bg-[#2A721D] text-white px-2.5 py-1 rounded-full">
                Say hello
              </span>
            </div>

            <div className="p-4 space-y-3 max-h-64 overflow-y-auto bg-[#F7FAF2]">
              {cohortMessages.length === 0 ? (
                <p className="text-xs text-[#183A1D]/60 text-center py-4">
                  No messages yet—say hello to fellow newcomers in {currentCity.name}!
                </p>
              ) : (
                cohortMessages.map((msg) => {
                  const isMe = user && msg.sender_id === user.id;
                  return (
                    <div
                      key={msg.id}
                      className={`flex flex-col ${isMe ? 'items-end' : 'items-start'}`}
                    >
                      <span className="text-[10px] text-[#183A1D]/60 mb-0.5 px-1">
                        {isMe ? 'You' : msg.sender_name}
                      </span>
                      <div
                        className={`px-3.5 py-2 rounded-2xl text-xs max-w-[85%] ${
                          isMe
                            ? 'bg-[#2A721D] text-white rounded-br-sm'
                            : 'bg-white border border-[#183A1D]/12 text-[#183A1D] rounded-bl-sm'
                        }`}
                      >
                        {msg.content}
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <form
              onSubmit={handleSendCohortMessage}
              className="p-3 bg-white border-t border-[#183A1D]/10 flex gap-2"
            >
              <input
                type="text"
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                placeholder={user ? `Say hi to newcomers in ${currentCity.name}...` : 'Sign in to chat with newcomers...'}
                className="flex-1 text-xs bg-[#E8F0DB]/50 rounded-full px-3.5 py-2 focus:outline-none focus:ring-1 focus:ring-[#2A721D]"
              />
              <button
                type="submit"
                className="w-8 h-8 rounded-full bg-[#2A721D] text-white flex items-center justify-center hover:bg-[#183A1D] transition"
              >
                <Send className="w-3.5 h-3.5" />
              </button>
            </form>
          </section>

          <section className="bg-[#F59E0B]/15 border border-[#F59E0B]/40 rounded-2xl p-4 space-y-3">
            <div className="flex items-center gap-2 text-[#183A1D] font-serif font-semibold">
              <HeartHandshake className="w-5 h-5 text-[#F59E0B]" />
              <h3>Never Walk In Alone</h3>
            </div>
            <p className="text-xs text-[#183A1D]/80 leading-relaxed">
              Heading to a queer comedy night, pride mixer, or community group in {currentCity.name} for the first time? Post a <strong>Walk-In Buddy</strong> request to meet outside 15 minutes early.
            </p>
            <button
              onClick={() => openHostModalWithDefaults(undefined, undefined, 'walk_in_buddy')}
              className="text-xs font-semibold bg-[#183A1D] text-[#F59E0B] px-4 py-2 rounded-full hover:bg-[#2A721D] hover:text-white transition"
            >
              + Request a Walk-In Buddy
            </button>
          </section>
        </main>
      )}

      {/* TAB 3: SAFE SPACES DIRECTORY */}
      {activeTab === 'spaces' && (
        <main className="max-w-md mx-auto px-4 pt-5 space-y-4">
          <div>
            <h2 className="text-2xl font-serif font-semibold text-[#183A1D]">Safe Spaces</h2>
            <p className="text-sm text-[#183A1D]/75">
              Community-vetted third places across {currentCity.name}.
            </p>
          </div>

          <div className="flex gap-2">
            {['All', 'Sober', 'Step-Free'].map((f) => (
              <button
                key={f}
                onClick={() => setSpaceFilter(f)}
                className={`px-3.5 py-1.5 rounded-full text-xs font-medium transition ${
                  spaceFilter === f
                    ? 'bg-[#183A1D] text-[#E8F0DB]'
                    : 'bg-white border border-[#183A1D]/15 text-[#183A1D]/80'
                }`}
              >
                {f}
              </button>
            ))}
          </div>

          <div className="space-y-3">
            {filteredSpaces.map((space) => {
              const hasVouched = vouchedIds.includes(space.id);
              return (
                <article
                  key={space.id}
                  className="bg-white rounded-2xl p-4 border border-[#183A1D]/12 shadow-sm space-y-2.5"
                >
                  <div className="flex items-start justify-between">
                    <div>
                      <div className="flex items-center gap-1.5">
                        <h3 className="text-base font-serif font-semibold text-[#183A1D]">
                          {space.name}
                        </h3>
                        {space.is_verified_partner && (
                          <ShieldCheck className="w-4 h-4 text-[#2A721D]" />
                        )}
                      </div>
                      <p className="text-xs text-[#183A1D]/65">
                        {space.neighborhood} • {space.category}
                      </p>
                    </div>
                    <button
                      onClick={() => handleVouchSpace(space)}
                      className={`text-[11px] font-semibold px-2.5 py-1 rounded-full transition ${
                        hasVouched
                          ? 'bg-[#2A721D] text-white'
                          : 'bg-[#E8F0DB] text-[#183A1D] hover:bg-[#AEA42D]/30'
                      }`}
                    >
                      {hasVouched ? `Vouched (${space.vouch_count})` : `Vouch (${space.vouch_count})`}
                    </button>
                  </div>

                  <p className="text-xs text-[#183A1D]/80 leading-relaxed">
                    {space.description}
                  </p>

                  <div className="flex items-center justify-between pt-1 gap-2">
                    <div className="flex flex-wrap gap-1.5">
                      {space.safety_tags?.map((tag) => (
                        <span
                          key={tag}
                          className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-[#E8F0DB]/70 text-[#183A1D]"
                        >
                          {tag}
                        </span>
                      ))}
                    </div>
                    <button
                      onClick={() =>
                        openHostModalWithDefaults(space.neighborhood, `Meet at ${space.name}`)
                      }
                      className="whitespace-nowrap text-[11px] font-semibold text-[#2A721D] hover:underline"
                    >
                      + Host Here
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        </main>
      )}

      {/* TAB 4: MY PLANS & VIBE CHECK */}
      {activeTab === 'my-plans' && (
        <main className="max-w-md mx-auto px-4 pt-5 space-y-5">
          <div>
            <h2 className="text-2xl font-serif font-semibold text-[#183A1D]">My Plans</h2>
            <p className="text-sm text-[#183A1D]/75">
              Your upcoming hangouts & post-meetup vibe checks in {currentCity.name}.
            </p>
          </div>

          <section className="bg-white rounded-2xl p-4 border-2 border-[#F59E0B]/60 shadow-sm space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-[#608D1C]">
                2-Tap Vibe Check
              </span>
              <span className="text-[11px] text-[#183A1D]/60">Community Safety</span>
            </div>
            <h3 className="text-base font-serif font-semibold text-[#183A1D]">
              How was your last Lantern meetup?
            </h3>
            {vibeCheckDone ? (
              <div role="status" className="space-y-3 rounded-xl bg-[#E8F0DB] p-3 text-xs text-[#2A721D]">
                <p className="font-medium">{vibeCheckMessage}</p>
                <button
                  type="button"
                  onClick={() => {
                    setVibeCheckDone(false);
                    setVibeCheckMessage('');
                  }}
                  className="font-semibold underline"
                >
                  Start another check
                </button>
              </div>
            ) : !vibeCheckPath ? (
              <div className="flex gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => void startVibeCheck('rating')}
                  disabled={isLoadingVibeCheckPlans}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 bg-[#2A721D] text-white text-xs font-semibold py-2.5 rounded-full hover:bg-[#183A1D] transition"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  {isLoadingVibeCheckPlans ? 'Loading…' : 'Felt Safe & Welcome'}
                </button>
                <button
                  type="button"
                  onClick={() => void startVibeCheck('report')}
                  disabled={isLoadingVibeCheckPlans}
                  className="px-3.5 py-2.5 rounded-full border border-[#183A1D]/20 text-xs font-medium text-[#183A1D]/75 hover:bg-[#E8F0DB]/50 disabled:opacity-60"
                >
                  {isLoadingVibeCheckPlans ? 'Loading…' : 'Report Issue'}
                </button>
              </div>
            ) : (
              <form onSubmit={submitVibeCheck} className="space-y-3 rounded-xl bg-[#F7FAF2] p-3">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-[#608D1C]">
                  Step 2 of 2 · {vibeCheckPath === 'rating' ? 'Rate the meetup' : 'Report an issue'}
                </p>
                <label htmlFor="vibe-check-meetup" className="block text-xs font-semibold text-[#183A1D]">
                  Which meetup?
                </label>
                <select
                  id="vibe-check-meetup"
                  required
                  value={vibeCheckPlanId}
                  onChange={(event) => setVibeCheckPlanId(event.target.value)}
                  className="w-full rounded-xl border border-[#183A1D]/20 bg-white px-3 py-2.5 text-xs focus:outline-none focus:border-[#2A721D]"
                >
                  {vibeCheckPlans.map((plan) => (
                    <option key={plan.id} value={plan.id}>
                      {plan.title} — {LAUNCH_CITIES.find((city) => city.id === plan.city_id)?.name ?? plan.city_id} · {plan.starts_at_label}
                    </option>
                  ))}
                </select>

                {vibeCheckPath === 'rating' ? (
                  <div className="space-y-2">
                    <p className="text-xs font-semibold">Rate your experience out of 5</p>
                    <div role="radiogroup" aria-label="Meetup rating" className="flex items-center gap-1">
                      {[1, 2, 3, 4, 5].map((rating) => (
                        <button
                          key={rating}
                          type="button"
                          role="radio"
                          aria-checked={vibeCheckRating === rating}
                          aria-label={`${rating} out of 5 stars`}
                          onClick={() => setVibeCheckRating(rating)}
                          className="rounded-full p-1.5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#2A721D]"
                        >
                          <Star className={`h-6 w-6 ${vibeCheckRating >= rating ? 'fill-[#F59E0B] text-[#A36A00]' : 'text-[#183A1D]/35'}`} />
                        </button>
                      ))}
                    </div>
                    <button
                      type="submit"
                      disabled={isSubmittingVibeCheck || vibeCheckRating === 0}
                      className="w-full rounded-full bg-[#2A721D] py-2.5 text-xs font-semibold text-white hover:bg-[#183A1D] disabled:opacity-60"
                    >
                      {isSubmittingVibeCheck ? 'Saving…' : 'Submit rating'}
                    </button>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <label htmlFor="vibe-check-details" className="block text-xs font-semibold">
                      Tell us what happened
                    </label>
                    <textarea
                      id="vibe-check-details"
                      required
                      minLength={1}
                      maxLength={3000}
                      rows={5}
                      value={vibeCheckDetails}
                      onChange={(event) => setVibeCheckDetails(event.target.value)}
                      placeholder="Share the details that will help Lantern staff understand and follow up."
                      className="w-full resize-y rounded-xl border border-[#183A1D]/20 bg-white px-3 py-2.5 text-xs focus:outline-none focus:border-[#2A721D]"
                    />
                    <button
                      type="submit"
                      disabled={isSubmittingVibeCheck || !vibeCheckDetails.trim()}
                      className="w-full rounded-full bg-[#183A1D] py-2.5 text-xs font-semibold text-white hover:bg-[#2A721D] disabled:opacity-60"
                    >
                      {isSubmittingVibeCheck ? 'Sending…' : 'Send report to Lantern'}
                    </button>
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setVibeCheckPath(null);
                    setVibeCheckError('');
                  }}
                  disabled={isSubmittingVibeCheck}
                  className="text-xs font-semibold text-[#183A1D]/70 underline disabled:opacity-60"
                >
                  Back
                </button>
              </form>
            )}
            {vibeCheckMessage && !vibeCheckDone && <p role="status" className="rounded-xl bg-[#E8F0DB] p-2.5 text-xs text-[#2A721D]">{vibeCheckMessage}</p>}
            {vibeCheckError && <p role="alert" className="rounded-xl bg-[#F9ECE8] p-2.5 text-xs text-[#853F32]">{vibeCheckError}</p>}
          </section>

          <section className="space-y-3">
            {isSupporter && <div className="rounded-xl border border-[#183A1D]/10 bg-[#F5F9EE] p-3 text-xs text-[#183A1D]/70"><span className="font-semibold text-[#2A721D]">Your saved preferences are on.</span> <Link href="/supporter" className="underline">Edit them</Link></div>}
            {calendarMessage && <p role="status" className="rounded-xl bg-[#E8F0DB] p-3 text-xs">{calendarMessage}</p>}
            <h3 className="text-sm font-semibold text-[#183A1D]/80">
              Upcoming Spots ({myJoinedPlans.length})
            </h3>
            {!user ? (
              <div className="bg-white rounded-2xl p-6 text-center border border-[#183A1D]/12 space-y-3">
                <p className="text-sm font-medium text-[#183A1D]">Sign in to see your saved plans</p>
                <button
                  onClick={() => setIsAuthModalOpen(true)}
                  className="bg-[#2A721D] text-white text-xs font-semibold px-5 py-2.5 rounded-full"
                >
                  Sign in or create an account
                </button>
              </div>
            ) : myJoinedPlans.length === 0 ? (
              <div className="bg-white rounded-2xl p-6 text-center border border-[#183A1D]/12 space-y-2">
                <p className="text-sm font-medium text-[#183A1D]">No plans reserved yet</p>
                <p className="text-xs text-[#183A1D]/65">
                  Head over to The Porch to grab a spot at a local hangout!
                </p>
              </div>
            ) : (
              myJoinedPlans.map((plan) => (
                <div
                  key={plan.id}
                  className="bg-white rounded-2xl p-4 border border-[#183A1D]/12 shadow-sm space-y-2"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-[#2A721D]">
                      {plan.starts_at_label}
                    </span>
                    <span className="text-[11px] bg-[#183A1D] text-[#F59E0B] px-2.5 py-0.5 rounded-full font-medium">
                      Spot Reserved
                    </span>
                  </div>
                  <h4 className="font-serif font-semibold text-base text-[#183A1D]">
                    {plan.title}
                  </h4>
                  <p className="text-xs text-[#183A1D]/70">
                    {plan.neighborhood} • Hosted by {plan.host_name}
                  </p>
                  <p className="text-xs bg-[#E8F0DB] text-[#183A1D] px-3 py-1.5 rounded-lg">
                    <strong>Meeting Spot:</strong> {plan.exact_meeting_spot}
                  </p>
                  {isSupporter && <button onClick={() => addPlanToCalendar(plan)} className="inline-flex items-center gap-1.5 rounded-full border border-[#183A1D]/15 px-3 py-1.5 text-[11px] font-semibold text-[#2A721D] hover:bg-[#E8F0DB]"><CalendarDays className="h-3.5 w-3.5" /> Add to calendar</button>}
                </div>
              ))
            )}
          </section>

          <section className="space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-[#183A1D]/80">Hosted plans ({hostedPlans.length})</h3>
                <p className="text-[11px] text-[#183A1D]/60">Edits go back to staff for approval.</p>
              </div>
              {user && canHostPremiumPlans && (
                <button onClick={() => openHostModalWithDefaults()} className="rounded-full bg-[#2A721D] px-3 py-2 text-[11px] font-semibold text-white hover:bg-[#183A1D]">
                  + New plan
                </button>
              )}
            </div>
            {hostPlanMessage && <p role="status" className="rounded-xl bg-[#E8F0DB] p-3 text-xs text-[#183A1D]">{hostPlanMessage}</p>}
            {!user ? (
              <p className="rounded-xl bg-white p-4 text-xs text-[#183A1D]/70">Sign in to manage plans you host.</p>
            ) : hostedPlans.length === 0 ? (
              <p className="rounded-xl bg-white p-4 text-xs text-[#183A1D]/70">You have not hosted any plans yet.</p>
            ) : hostedPlans.map((plan) => (
              <article key={plan.id} className="space-y-2 rounded-2xl border border-[#183A1D]/12 bg-white p-4 shadow-sm">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h4 className="font-serif font-semibold text-base">{plan.title}</h4>
                    <p className="text-xs text-[#183A1D]/65">{LAUNCH_CITIES.find((city) => city.id === plan.city_id)?.name} • {plan.neighborhood} • {plan.starts_at_label}</p>
                  </div>
                  <span className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-semibold ${
                    plan.host_cancelled_at ? 'bg-[#984b3c]/10 text-[#984b3c]' :
                    plan.moderation_status === 'approved' ? 'bg-[#E8F0DB] text-[#2A721D]' : 'bg-[#F59E0B]/20 text-[#183A1D]'
                  }`}>
                    {plan.host_cancelled_at ? 'Cancelled' : plan.moderation_status === 'approved' ? 'Live' : `Review: ${plan.moderation_status}`}
                  </span>
                </div>
                <p className="text-xs text-[#183A1D]/70">
                  {plan.ticket_price_pence ? `Paid • £${(plan.ticket_price_pence / 100).toFixed(2)} per ticket` : 'Free event'}
                </p>
                {!plan.host_cancelled_at && (
                  <div className="flex gap-2 pt-1">
                    <button
                      onClick={() => openHostedPlanForEdit(plan)}
                      disabled={hostPlanBusyId === plan.id}
                      className="rounded-full border border-[#183A1D]/20 px-3 py-1.5 text-[11px] font-semibold text-[#2A721D] disabled:opacity-50"
                    >
                      Edit
                    </button>
                    <button
                      onClick={() => void cancelHostedPlan(plan)}
                      disabled={hostPlanBusyId === plan.id}
                      className="rounded-full border border-[#984b3c]/30 px-3 py-1.5 text-[11px] font-semibold text-[#984b3c] disabled:opacity-50"
                    >
                      {hostPlanBusyId === plan.id ? 'Cancelling…' : 'Cancel plan'}
                    </button>
                  </div>
                )}
              </article>
            ))}
          </section>
        </main>
      )}

      {/* AUTH CHOICE MODAL */}
      {isAuthModalOpen && (
        <div className="fixed inset-0 z-50 bg-[#183A1D]/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div role="dialog" aria-modal="true" aria-labelledby="auth-choice-heading" className="bg-white w-full max-w-sm rounded-3xl p-6 shadow-xl border border-[#183A1D]/15 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Flame className="w-5 h-5 text-[#F59E0B] fill-[#F59E0B]" />
                <h3 id="auth-choice-heading" className="text-lg font-serif font-bold text-[#183A1D]">Your Lantern account</h3>
              </div>
              <button
                onClick={() => {
                  setIsAuthModalOpen(false);
                  setAuthError('');
                }}
                aria-label="Close account options"
                className="p-1.5 rounded-full hover:bg-[#E8F0DB]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-sm text-[#183A1D]/75 leading-relaxed">
              {authError || 'Use your email and password to sign in or create a Lantern account.'}
            </p>
            <div className="grid gap-2">
              <Link href="/sign-in" className="inline-flex items-center justify-center bg-[#183A1D] hover:bg-[#2A721D] text-white font-semibold py-3 rounded-full transition text-sm">
                Sign in
              </Link>
              <Link href="/sign-up" className="inline-flex items-center justify-center border border-[#183A1D]/20 bg-[#E8F0DB]/60 hover:bg-[#E8F0DB] text-[#183A1D] font-semibold py-3 rounded-full transition text-sm">
                Create an account
              </Link>
            </div>
          </div>
        </div>
      )}

      {isSupporterPromptOpen && (
        <div className="fixed inset-0 z-50 bg-[#183A1D]/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div role="dialog" aria-modal="true" aria-labelledby="supporter-hosting-heading" className="bg-white w-full max-w-sm rounded-3xl p-6 shadow-xl border border-[#183A1D]/15 space-y-4">
            <div className="flex items-center justify-between">
              <h3 id="supporter-hosting-heading" className="text-lg font-serif font-bold text-[#183A1D]">Micro-Meetups are a Supporter perk</h3>
              <button onClick={() => setIsSupporterPromptOpen(false)} aria-label="Close Supporter information" className="p-1.5 rounded-full hover:bg-[#E8F0DB]">
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-sm leading-relaxed text-[#183A1D]/75">
              An active Supporter membership or CRM staff/admin access is needed to host Micro-Meetups or paid events. Any signed-in member can submit a free Walk-In Buddy request. All submissions are reviewed by Lantern staff before appearing in the community.
            </p>
            <Link href="/supporter" className="inline-flex w-full items-center justify-center rounded-full bg-[#183A1D] px-4 py-3 text-sm font-semibold text-white transition hover:bg-[#2A721D]">
              Become a Supporter
            </Link>
          </div>
        </div>
      )}

      {/* HOST A PLAN MODAL */}
      {isHostModalOpen && (
        <div className="fixed inset-0 z-50 bg-[#183A1D]/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-4">
          <div className="bg-white w-full max-w-md rounded-3xl p-5 shadow-xl border border-[#183A1D]/15 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-[#183A1D]/10 pb-3">
              <div className="flex items-center gap-2">
                <Flame className="w-5 h-5 text-[#F59E0B] fill-[#F59E0B]" />
                <h3 className="text-lg font-serif font-bold text-[#183A1D]">
                  {editingPlanId
                    ? planType === 'walk_in_buddy' ? 'Edit Walk-In Buddy request' : 'Edit hosted plan'
                    : planType === 'walk_in_buddy' ? 'Request a Walk-In Buddy' : `Host in ${LAUNCH_CITIES.find((city) => city.id === planCityId)?.name ?? currentCity.name}`}
                </h3>
              </div>
              <button
                onClick={() => setIsHostModalOpen(false)}
                className="p-1.5 rounded-full hover:bg-[#E8F0DB] text-[#183A1D]/70"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handlePlanSubmit} className="space-y-3.5 text-xs">
              <div>
                <label className="block font-semibold text-[#183A1D] mb-1.5">
                  What kind of plan is this?
                </label>
                {canHostPremiumPlans ? <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setPlanType('micro_meetup')}
                    className={`py-2 px-3 rounded-xl font-semibold border text-center transition ${
                      planType === 'micro_meetup'
                        ? 'bg-[#183A1D] text-[#E8F0DB] border-[#183A1D]'
                        : 'bg-[#F7FAF2] text-[#183A1D]/75 border-[#183A1D]/15'
                    }`}
                  >
                    Micro-Meetup
                  </button>
                  <button
                    type="button"
                    onClick={() => setPlanType('walk_in_buddy')}
                    className={`py-2 px-3 rounded-xl font-semibold border text-center transition ${
                      planType === 'walk_in_buddy'
                        ? 'bg-[#F59E0B] text-[#183A1D] border-[#F59E0B]'
                        : 'bg-[#F7FAF2] text-[#183A1D]/75 border-[#183A1D]/15'
                    }`}
                  >
                    Walk-In Buddy
                  </button>
                </div> : <p className="rounded-xl bg-[#F59E0B]/15 p-3 text-[#183A1D]/80">
                  Free Walk-In Buddy requests are open to every signed-in Lantern member. Micro-Meetups and paid events require Supporter or CRM staff/admin access.
                </p>}
              </div>

              <div>
                <label htmlFor="plan-city" className="block font-semibold text-[#183A1D] mb-1">City</label>
                <select
                  id="plan-city"
                  value={planCityId ?? currentCity.id}
                  onChange={(e) => {
                    const city = LAUNCH_CITIES.find((item) => item.id === e.target.value);
                    if (city) {
                      setPlanCityId(city.id);
                      setNeighborhood(city.neighborhoods[0]);
                    }
                  }}
                  className="w-full rounded-xl border border-[#183A1D]/20 px-3 py-2.5 text-xs bg-white focus:outline-none focus:border-[#2A721D]"
                >
                  {LAUNCH_CITIES.map((city) => <option key={city.id} value={city.id}>{city.name}</option>)}
                </select>
              </div>

              <div>
                <label className="block font-semibold text-[#183A1D] mb-1">Plan Title *</label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g., Sunday Coffee Walk or Queer Film Night Buddy"
                  className="w-full rounded-xl border border-[#183A1D]/20 px-3.5 py-2.5 text-xs focus:outline-none focus:border-[#2A721D]"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-semibold text-[#183A1D] mb-1">Neighborhood</label>
                  <select
                    value={neighborhood}
                    onChange={(e) => setNeighborhood(e.target.value)}
                    className="w-full rounded-xl border border-[#183A1D]/20 px-3 py-2.5 text-xs bg-white focus:outline-none focus:border-[#2A721D]"
                  >
                    {(LAUNCH_CITIES.find((city) => city.id === planCityId)?.neighborhoods ?? currentCity.neighborhoods).map((hood) => (
                      <option key={hood} value={hood}>
                        {hood}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-[#183A1D] mb-1">When</label>
                  <input
                    type="text"
                    value={startsAtLabel}
                    onChange={(e) => setStartsAtLabel(e.target.value)}
                    placeholder="e.g., Sat, 2:00 PM"
                    className="w-full rounded-xl border border-[#183A1D]/20 px-3.5 py-2.5 text-xs focus:outline-none focus:border-[#2A721D]"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-[#183A1D] mb-1">
                  Exact Meeting Spot * <span className="font-normal text-[#608D1C]">(Hidden until 2 hrs before)</span>
                </label>
                <input
                  type="text"
                  required
                  value={exactSpot}
                  onChange={(e) => setExactSpot(e.target.value)}
                  placeholder="e.g., Main entrance / cafe window table"
                  className="w-full rounded-xl border border-[#183A1D]/20 px-3.5 py-2.5 text-xs focus:outline-none focus:border-[#2A721D]"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5 items-center">
                <div>
                  <label className="block font-semibold text-[#183A1D] mb-1">
                    Max Group Size (2–8)
                  </label>
                  <select
                    value={maxSpots}
                    onChange={(e) => setMaxSpots(Number(e.target.value))}
                    className="w-full rounded-xl border border-[#183A1D]/20 px-3 py-2.5 text-xs bg-white focus:outline-none focus:border-[#2A721D]"
                  >
                    {[2, 3, 4, 5, 6, 7, 8].map((num) => (
                      <option key={num} value={num}>
                        {num} people max
                      </option>
                    ))}
                  </select>
                </div>
                <div className="pt-4">
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={isSoberFriendly}
                      onChange={(e) => setIsSoberFriendly(e.target.checked)}
                      className="rounded accent-[#2A721D] w-4 h-4"
                    />
                    <span className="font-semibold text-[#183A1D]">Sober-Friendly</span>
                  </label>
                </div>
              </div>

              <div>
                <label className="block font-semibold text-[#183A1D] mb-1">
                  Accessibility &amp; Vibe Note
                </label>
                <input
                  type="text"
                  value={accessibilityNote}
                  onChange={(e) => setAccessibilityNote(e.target.value)}
                  placeholder="e.g., Step-free access • Quiet vibe"
                  className="w-full rounded-xl border border-[#183A1D]/20 px-3.5 py-2.5 text-xs focus:outline-none focus:border-[#2A721D]"
                />
              </div>

              {canHostPremiumPlans && <div>
                <label htmlFor="plan-ticket-price" className="block font-semibold text-[#183A1D] mb-1">
                  Ticket price in GBP (leave blank for a free event)
                </label>
                <input
                  id="plan-ticket-price"
                  type="number"
                  min="0.30"
                  max="10000"
                  step="0.01"
                  inputMode="decimal"
                  value={ticketPricePounds}
                  onChange={(e) => setTicketPricePounds(e.target.value)}
                  placeholder="e.g. 8.50"
                  className="w-full rounded-xl border border-[#183A1D]/20 px-3.5 py-2.5 text-xs focus:outline-none focus:border-[#2A721D]"
                />
                <p className="mt-1 text-[11px] leading-relaxed text-[#183A1D]/65">
                  Paid events are hidden until staff approve them. Guests pay securely through Stripe Checkout.
                </p>
              </div>}

              {hostPlanMessage && <p role="alert" className="rounded-xl bg-[#984b3c]/10 p-3 text-xs text-[#984b3c]">{hostPlanMessage}</p>}

              <button
                type="submit"
                disabled={isSubmittingPlan}
                className="w-full bg-[#2A721D] hover:bg-[#183A1D] text-white font-semibold py-3 rounded-full shadow-sm transition text-sm disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isSubmittingPlan ? 'Saving…' : editingPlanId ? 'Save changes for review' : planType === 'walk_in_buddy' ? 'Submit buddy request for approval' : 'Submit plan for approval'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Bottom Navigation */}
      <nav className="fixed bottom-0 inset-x-0 bg-white border-t border-[#183A1D]/15 px-4 py-2.5">
        <div className="max-w-md mx-auto grid grid-cols-4 text-center text-[11px] font-medium">
          <button
            onClick={() => setActiveTab('porch')}
            className={`flex flex-col items-center gap-1 transition ${
              activeTab === 'porch' ? 'text-[#2A721D] font-semibold' : 'text-[#183A1D]/60 hover:text-[#2A721D]'
            }`}
          >
            <Flame className={`w-5 h-5 ${activeTab === 'porch' ? 'text-[#F59E0B] fill-[#F59E0B]' : ''}`} />
            <span>The Porch</span>
          </button>
          <button
            onClick={() => setActiveTab('newcomers')}
            className={`flex flex-col items-center gap-1 transition ${
              activeTab === 'newcomers' ? 'text-[#2A721D] font-semibold' : 'text-[#183A1D]/60 hover:text-[#2A721D]'
            }`}
          >
            <Sparkles className={`w-5 h-5 ${activeTab === 'newcomers' ? 'text-[#F59E0B]' : ''}`} />
            <span>Newcomers</span>
          </button>
          <button
            onClick={() => setActiveTab('spaces')}
            className={`flex flex-col items-center gap-1 transition ${
              activeTab === 'spaces' ? 'text-[#2A721D] font-semibold' : 'text-[#183A1D]/60 hover:text-[#2A721D]'
            }`}
          >
            <Compass className={`w-5 h-5 ${activeTab === 'spaces' ? 'text-[#F59E0B]' : ''}`} />
            <span>Safe Spaces</span>
          </button>
          <button
            onClick={() => setActiveTab('my-plans')}
            className={`flex flex-col items-center gap-1 transition ${
              activeTab === 'my-plans' ? 'text-[#2A721D] font-semibold' : 'text-[#183A1D]/60 hover:text-[#2A721D]'
            }`}
          >
            <Users className={`w-5 h-5 ${activeTab === 'my-plans' ? 'text-[#F59E0B]' : ''}`} />
            <span>My Plans</span>
          </button>
        </div>
      </nav>
    </div>
  );
}
