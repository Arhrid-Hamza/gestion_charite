import { supabase } from './supabase'
import type {
  CharityAction,
  Donation,
  Organization,
  Participation,
  Role,
  User,
} from '../types'

type DbRow = Record<string, unknown>

function mapUser(row: DbRow): User {
  return {
    id: Number(row.id),
    fullName: String(row.full_name ?? ''),
    email: String(row.email ?? ''),
    role: (String(row.role ?? 'DONOR') as Role),
    preferredLanguage: String(row.preferred_language ?? 'fr'),
    phone: row.phone ? String(row.phone) : undefined,
    address: row.address ? String(row.address) : undefined,
    interests: row.interests ? String(row.interests) : undefined,
    joinedOrganizationId: row.joined_organization_id != null ? Number(row.joined_organization_id) : undefined,
    joinedOrganizationName: row.joined_organization_name ? String(row.joined_organization_name) : undefined,
    createdAt: row.created_at ? String(row.created_at) : undefined,
  }
}

function mapOrganization(row: DbRow): Organization {
  return {
    id: Number(row.id),
    name: String(row.name ?? ''),
    legalAddress: String(row.legal_address ?? ''),
    taxIdentificationNumber: String(row.tax_identification_number ?? ''),
    primaryContactName: String(row.primary_contact_name ?? ''),
    primaryContactEmail: String(row.primary_contact_email ?? ''),
    primaryContactPhone: row.primary_contact_phone ? String(row.primary_contact_phone) : undefined,
    logoUrl: row.logo_url ? String(row.logo_url) : undefined,
    description: row.description ? String(row.description) : undefined,
    mission: row.mission ? String(row.mission) : undefined,
    adminUserId: row.admin_user_id != null ? Number(row.admin_user_id) : undefined,
    status: String(row.status ?? 'PENDING') as Organization['status'],
    createdAt: row.created_at ? String(row.created_at) : undefined,
  }
}

function mapAction(row: DbRow): CharityAction {
  return {
    id: Number(row.id),
    title: String(row.title ?? ''),
    description: String(row.description ?? ''),
    targetAmount: Number(row.target_amount ?? 0),
    collectedAmount: Number(row.collected_amount ?? 0),
    status: String(row.status ?? 'OPEN') as CharityAction['status'],
    organizationId: Number(row.organization_id ?? 0),
    organizationName: row.organization_name ? String(row.organization_name) : undefined,
    categoryName: row.category_name ? String(row.category_name) : undefined,
    startDate: row.start_date ? String(row.start_date) : undefined,
    endDate: row.end_date ? String(row.end_date) : undefined,
    location: row.location ? String(row.location) : undefined,
    mediaUrls: row.media_urls ? String(row.media_urls) : row.image ? String(row.image) : undefined,
    createdAt: row.created_at ? String(row.created_at) : undefined,
  }
}

function mapDonation(row: DbRow): Donation {
  return {
    id: Number(row.id),
    donorName: row.donor_name ? String(row.donor_name) : undefined,
    donorEmail: row.donor_email ? String(row.donor_email) : undefined,
    amount: Number(row.amount ?? 0),
    message: row.message ? String(row.message) : undefined,
    actionId: row.action_id != null ? Number(row.action_id) : undefined,
    donorUserId: Number(row.donor_user_id ?? 0),
    paymentMethod: String(row.payment_method ?? 'NO_PAYMENT') as Donation['paymentMethod'],
    transactionId: String(row.transaction_id ?? ''),
    status: String(row.status ?? 'CONFIRMED'),
    createdAt: row.created_at ? String(row.created_at) : undefined,
  }
}

function mapParticipation(row: DbRow): Participation {
  return {
    id: Number(row.id),
    participantName: row.participant_name ? String(row.participant_name) : undefined,
    participantUserId: Number(row.participant_user_id ?? 0),
    actionId: row.action_id != null ? Number(row.action_id) : undefined,
    actionTitle: row.action_title ? String(row.action_title) : undefined,
    roleInAction: String(row.role_in_action ?? 'VOLUNTEER'),
    joinedAt: row.joined_at ? String(row.joined_at) : undefined,
    createdAt: row.created_at ? String(row.created_at) : undefined,
  }
}

function parseBody(init?: RequestInit): Record<string, unknown> {
  if (!init?.body || typeof init.body !== 'string') return {}
  try {
    return JSON.parse(init.body) as Record<string, unknown>
  } catch {
    return {}
  }
}

export async function fetchCurrentAppUser(): Promise<User | null> {
  const { data: sessionData } = await supabase.auth.getSession()
  const authUser = sessionData.session?.user
  if (!authUser) return null

  const { data, error } = await supabase
    .from('users')
    .select('*')
    .eq('auth_user_id', authUser.id)
    .maybeSingle()

  if (error) throw new Error(error.message)
  if (data) return mapUser(data)

  // Fallback by email if trigger hasn't linked yet
  if (authUser.email) {
    const { data: byEmail, error: emailErr } = await supabase
      .from('users')
      .select('*')
      .eq('email', authUser.email.toLowerCase())
      .maybeSingle()
    if (emailErr) throw new Error(emailErr.message)
    if (byEmail) return mapUser(byEmail)
  }

  return null
}

function normalizeCategoryFilter(raw: string): string {
  const v = raw.trim().toLowerCase()
  if (v === 'sante' || v === 'santé' || v === 'health') return 'Health'
  if (v === 'environnement' || v === 'environment') return 'Environment'
  if (v === 'education' || v === 'éducation') return 'Education'
  if (v === 'food' || v === 'alimentation') return 'Food'
  if (v === 'emergency relief' || v === 'urgence') return 'Emergency Relief'
  return raw
}

export async function supabaseApiCall<T>(path: string, init?: RequestInit): Promise<T> {
  const method = (init?.method ?? 'GET').toUpperCase()
  const [pathname, queryString] = path.split('?')
  const params = new URLSearchParams(queryString || '')
  const body = parseBody(init)

  // ── AUTH ──────────────────────────────────────────────────────────────
  if (pathname === '/auth/register' && method === 'POST') {
    const email = String(body.email ?? '').trim().toLowerCase()
    const password = String(body.password ?? '')
    const fullName = String(body.fullName ?? '').trim()
    if (!email || !password || !fullName) {
      throw new Error('fullName, email et password sont obligatoires')
    }

    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        emailRedirectTo: typeof window !== 'undefined' ? window.location.origin : undefined,
        data: {
          full_name: fullName,
          phone: body.phone ?? null,
          address: body.address ?? null,
          preferred_language: body.preferredLanguage ?? 'fr',
          interests: body.interests ?? null,
          role: body.role ?? 'DONOR',
        },
      },
    })

    if (error) throw new Error(error.message)
    if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
      throw new Error('Un compte existe déjà avec cet email')
    }

    if (!data.session) {
      throw new Error('Compte créé ! Vérifiez votre boîte mail pour confirmer votre adresse, puis connectez-vous.')
    }

    const profile = await fetchCurrentAppUser()
    if (!profile) {
      throw new Error('Profil utilisateur introuvable après inscription')
    }
    return profile as T
  }

  if (pathname === '/auth/login' && method === 'POST') {
    const email = String(body.email ?? '').trim().toLowerCase()
    const password = String(body.password ?? '')
    const { data, error } = await supabase.auth.signInWithPassword({ email, password })
    if (error) {
      if (/email not confirmed/i.test(error.message)) {
        throw new Error('Veuillez confirmer votre adresse email avant de vous connecter.')
      }
      throw new Error('Identifiants invalides')
    }
    if (!data.user) throw new Error('Identifiants invalides')

    const profile = await fetchCurrentAppUser()
    if (!profile) throw new Error('Profil utilisateur introuvable')

    return {
      message: 'Connexion reussie',
      userId: profile.id,
      email: profile.email,
      role: profile.role,
    } as T
  }

  // ── USERS ─────────────────────────────────────────────────────────────
  if (pathname === '/users' && method === 'GET') {
    const profile = await fetchCurrentAppUser()
    if (!profile) return [] as T
    return [profile] as T
  }

  const userJoinMatch = pathname.match(/^\/users\/(\d+)\/join-organization\/(\d+)$/)
  if (userJoinMatch && method === 'PUT') {
    const userId = Number(userJoinMatch[1])
    const orgId = Number(userJoinMatch[2])
    const { data: org, error: orgErr } = await supabase
      .from('organizations')
      .select('id, name')
      .eq('id', orgId)
      .single()
    if (orgErr) throw new Error(orgErr.message)

    const { data, error } = await supabase
      .from('users')
      .update({
        joined_organization_id: org.id,
        joined_organization_name: org.name,
      })
      .eq('id', userId)
      .select('*')
      .single()
    if (error) throw new Error(error.message)
    return mapUser(data) as T
  }

  const userIdMatch = pathname.match(/^\/users\/(\d+)$/)
  if (userIdMatch) {
    const userId = Number(userIdMatch[1])
    if (method === 'GET') {
      const { data, error } = await supabase.from('users').select('*').eq('id', userId).single()
      if (error) throw new Error(error.message)
      return mapUser(data) as T
    }
    if (method === 'PUT') {
      const updates: Record<string, unknown> = {}
      if (body.fullName !== undefined) updates.full_name = body.fullName
      if (body.phone !== undefined) updates.phone = body.phone
      if (body.address !== undefined) updates.address = body.address
      if (body.preferredLanguage !== undefined) updates.preferred_language = body.preferredLanguage
      if (body.interests !== undefined) updates.interests = body.interests
      if (body.joinedOrganizationId !== undefined) updates.joined_organization_id = body.joinedOrganizationId
      if (body.joinedOrganizationName !== undefined) updates.joined_organization_name = body.joinedOrganizationName

      const { data, error } = await supabase
        .from('users')
        .update(updates)
        .eq('id', userId)
        .select('*')
        .single()
      if (error) throw new Error(error.message)
      return mapUser(data) as T
    }
  }

  // ── ORGANIZATIONS ─────────────────────────────────────────────────────
  if (pathname === '/organizations/login' && method === 'POST') {
    const email = String(body.email ?? '').trim().toLowerCase()
    const password = String(body.password ?? '')
    const { data, error } = await supabase.auth.signInWithPassword({ email, password })
    if (error || !data.user) throw new Error('Identifiants organisation invalides')

    const profile = await fetchCurrentAppUser()
    const { data: org, error: orgErr } = await supabase
      .from('organizations')
      .select('*')
      .or(`primary_contact_email.ilike.${email},owner_auth_id.eq.${data.user.id}`)
      .limit(1)
      .maybeSingle()

    if (orgErr) throw new Error(orgErr.message)
    if (!org) throw new Error('Aucune organisation liée à ce compte')

    return {
      organization: mapOrganization(org),
      user: profile ?? undefined,
    } as T
  }

  if (pathname === '/organizations/pending' && method === 'GET') {
    const { data, error } = await supabase
      .from('organizations')
      .select('*')
      .eq('status', 'PENDING')
      .order('created_at', { ascending: false })
    if (error) throw new Error(error.message)
    return (data ?? []).map(mapOrganization) as T
  }

  if (pathname === '/organizations' && method === 'GET') {
    const { data, error } = await supabase
      .from('organizations')
      .select('*')
      .order('id', { ascending: true })
    if (error) throw new Error(error.message)
    return (data ?? []).map(mapOrganization) as T
  }

  if (pathname === '/organizations' && method === 'POST') {
    let currentUser = await fetchCurrentAppUser()
    let { data: sessionData } = await supabase.auth.getSession()

    // Organization self-registration from AuthPage includes a password
    if (!sessionData.session && body.password && body.primaryContactEmail) {
      const email = String(body.primaryContactEmail).trim().toLowerCase()
      const password = String(body.password)
      const { data: signUpData, error: signUpErr } = await supabase.auth.signUp({
        email,
        password,
        options: {
          emailRedirectTo: typeof window !== 'undefined' ? window.location.origin : undefined,
          data: {
            full_name: String(body.primaryContactName ?? body.name ?? 'Organizer'),
            phone: body.primaryContactPhone ?? null,
            role: 'ORGANIZER',
          },
        },
      })
      if (signUpErr) throw new Error(signUpErr.message)
      if (!signUpData.session) {
        throw new Error('Compte organisateur créé ! Vérifiez votre email pour confirmer votre adresse avant de continuer.')
      }
      sessionData = { session: signUpData.session }
      currentUser = await fetchCurrentAppUser()
    }

    const authUid = sessionData.session?.user?.id
    if (!authUid) {
      throw new Error('Vous devez être connecté pour créer une organisation')
    }

    const { data, error } = await supabase
      .from('organizations')
      .insert({
        name: body.name,
        legal_address: body.legalAddress,
        tax_identification_number: body.taxIdentificationNumber,
        primary_contact_name: body.primaryContactName,
        primary_contact_email: body.primaryContactEmail,
        primary_contact_phone: body.primaryContactPhone ?? null,
        logo_url: body.logoUrl ?? null,
        description: body.description ?? null,
        mission: body.mission ?? null,
        admin_user_id: body.adminUserId ?? currentUser?.id ?? null,
        owner_auth_id: authUid,
        status: body.status ?? 'PENDING',
      })
      .select('*')
      .single()

    if (error) throw new Error(error.message)
    return mapOrganization(data) as T
  }

  const orgApproveMatch = pathname.match(/^\/organizations\/(\d+)\/approve$/)
  if (orgApproveMatch && (method === 'PUT' || method === 'POST')) {
    const orgId = Number(orgApproveMatch[1])
    const { data, error } = await supabase
      .from('organizations')
      .update({ status: 'ACTIVE' })
      .eq('id', orgId)
      .select('*')
      .single()
    if (error) throw new Error(error.message)
    return mapOrganization(data) as T
  }

  const orgIdMatch = pathname.match(/^\/organizations\/(\d+)$/)
  if (orgIdMatch) {
    const orgId = Number(orgIdMatch[1])
    if (method === 'GET') {
      const { data, error } = await supabase.from('organizations').select('*').eq('id', orgId).single()
      if (error) throw new Error(error.message)
      return mapOrganization(data) as T
    }
    if (method === 'PUT') {
      const updates: Record<string, unknown> = {}
      if (body.name !== undefined) updates.name = body.name
      if (body.legalAddress !== undefined) updates.legal_address = body.legalAddress
      if (body.taxIdentificationNumber !== undefined) updates.tax_identification_number = body.taxIdentificationNumber
      if (body.primaryContactName !== undefined) updates.primary_contact_name = body.primaryContactName
      if (body.primaryContactEmail !== undefined) updates.primary_contact_email = body.primaryContactEmail
      if (body.primaryContactPhone !== undefined) updates.primary_contact_phone = body.primaryContactPhone
      if (body.logoUrl !== undefined) updates.logo_url = body.logoUrl
      if (body.description !== undefined) updates.description = body.description
      if (body.mission !== undefined) updates.mission = body.mission

      const { data, error } = await supabase
        .from('organizations')
        .update(updates)
        .eq('id', orgId)
        .select('*')
        .single()
      if (error) throw new Error(error.message)
      return mapOrganization(data) as T
    }
  }

  // ── CHARITY ACTIONS ───────────────────────────────────────────────────
  if (pathname === '/charity-actions' && method === 'GET') {
    let query = supabase.from('charity_actions').select('*')
    const category = params.get('category')
    const orgId = params.get('organizationId')
    const popular = params.get('popular')

    if (category) {
      query = query.ilike('category_name', normalizeCategoryFilter(category))
    }
    if (orgId) {
      query = query.eq('organization_id', Number(orgId))
    }
    query = popular === 'true'
      ? query.order('collected_amount', { ascending: false })
      : query.order('id', { ascending: false })

    const { data, error } = await query
    if (error) throw new Error(error.message)
    return (data ?? []).map(mapAction) as T
  }

  const recMatch = pathname.match(/^\/charity-actions\/recommended\/(\d+)$/)
  if (recMatch && method === 'GET') {
    const { data, error } = await supabase
      .from('charity_actions')
      .select('*')
      .in('status', ['OPEN', 'ACTIVE'])
      .order('collected_amount', { ascending: false })
      .limit(10)
    if (error) throw new Error(error.message)
    return (data ?? []).map(mapAction) as T
  }

  const createActionMatch = pathname.match(/^\/charity-actions\/organization\/(\d+)$/)
  if (createActionMatch && method === 'POST') {
    const orgId = Number(createActionMatch[1])
    const { data: org } = await supabase
      .from('organizations')
      .select('name')
      .eq('id', orgId)
      .maybeSingle()

    const { data, error } = await supabase
      .from('charity_actions')
      .insert({
        title: body.title,
        description: body.description,
        target_amount: Number(body.targetAmount ?? 0),
        collected_amount: 0,
        status: body.status ?? 'OPEN',
        organization_id: orgId,
        organization_name: org?.name ?? body.organizationName ?? null,
        category_name: body.categoryName ?? body.category ?? null,
        start_date: body.startDate || null,
        end_date: body.endDate || null,
        location: body.location ?? null,
        media_urls: typeof body.mediaUrls === 'string' ? body.mediaUrls : null,
      })
      .select('*')
      .single()
    if (error) throw new Error(error.message)
    return mapAction(data) as T
  }

  const archiveActionMatch = pathname.match(/^\/charity-actions\/(\d+)\/archive$/)
  if (archiveActionMatch && (method === 'PUT' || method === 'POST')) {
    const actionId = Number(archiveActionMatch[1])
    const { data, error } = await supabase
      .from('charity_actions')
      .update({ status: 'ARCHIVED' })
      .eq('id', actionId)
      .select('*')
      .single()
    if (error) throw new Error(error.message)
    return mapAction(data) as T
  }

  const actionIdMatch = pathname.match(/^\/charity-actions\/(\d+)$/)
  if (actionIdMatch) {
    const actionId = Number(actionIdMatch[1])
    if (method === 'GET') {
      const { data, error } = await supabase.from('charity_actions').select('*').eq('id', actionId).single()
      if (error) throw new Error(error.message)
      return mapAction(data) as T
    }
    if (method === 'PUT') {
      const updates: Record<string, unknown> = {}
      if (body.title !== undefined) updates.title = body.title
      if (body.description !== undefined) updates.description = body.description
      if (body.targetAmount !== undefined) updates.target_amount = Number(body.targetAmount)
      if (body.status !== undefined) updates.status = body.status
      if (body.categoryName !== undefined || body.category !== undefined) {
        updates.category_name = body.categoryName ?? body.category
      }
      if (body.startDate !== undefined) updates.start_date = body.startDate || null
      if (body.endDate !== undefined) updates.end_date = body.endDate || null
      if (body.location !== undefined) updates.location = body.location
      if (body.mediaUrls !== undefined) updates.media_urls = body.mediaUrls

      const { data, error } = await supabase
        .from('charity_actions')
        .update(updates)
        .eq('id', actionId)
        .select('*')
        .single()
      if (error) throw new Error(error.message)
      return mapAction(data) as T
    }
  }

  // ── DONATIONS ─────────────────────────────────────────────────────────
  const donationsUserMatch = pathname.match(/^\/donations\/user\/(\d+)$/)
  if (donationsUserMatch && method === 'GET') {
    const userId = Number(donationsUserMatch[1])
    const { data, error } = await supabase
      .from('donations')
      .select('*')
      .eq('donor_user_id', userId)
      .order('created_at', { ascending: false })
    if (error) throw new Error(error.message)
    return (data ?? []).map(mapDonation) as T
  }

  if (pathname === '/donations' && method === 'POST') {
    const currentUser = await fetchCurrentAppUser()
    const donorUserId = Number(body.donorUserId ?? currentUser?.id)
    const actionId = body.actionId ?? body.charityActionId
    const txId =
      String(body.transactionId ?? '').trim() ||
      `TXN-${Date.now()}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`

    const { data, error } = await supabase
      .from('donations')
      .insert({
        donor_name: body.donorName ?? currentUser?.fullName ?? null,
        donor_email: body.donorEmail ?? currentUser?.email ?? null,
        amount: Number(body.amount ?? 0),
        message: body.message ?? null,
        status: 'CONFIRMED',
        action_id: actionId != null ? Number(actionId) : null,
        donor_user_id: donorUserId,
        payment_method: body.paymentMethod ?? 'NO_PAYMENT',
        transaction_id: txId,
      })
      .select('*')
      .single()
    if (error) throw new Error(error.message)
    return mapDonation(data) as T
  }

  // ── PARTICIPATIONS ────────────────────────────────────────────────────
  const partUserMatch = pathname.match(/^\/participations\/user\/(\d+)$/)
  if (partUserMatch && method === 'GET') {
    const userId = Number(partUserMatch[1])
    const { data, error } = await supabase
      .from('participations')
      .select('*')
      .eq('participant_user_id', userId)
      .order('joined_at', { ascending: false })
    if (error) throw new Error(error.message)
    return (data ?? []).map(mapParticipation) as T
  }

  if (pathname === '/participations' && method === 'POST') {
    const currentUser = await fetchCurrentAppUser()
    const participantUserId = Number(body.participantUserId ?? currentUser?.id)
    const actionId = Number(body.actionId ?? body.charityActionId)

    const { data: actionRow } = await supabase
      .from('charity_actions')
      .select('title')
      .eq('id', actionId)
      .maybeSingle()

    const { data, error } = await supabase
      .from('participations')
      .insert({
        participant_name: body.participantName ?? currentUser?.fullName ?? null,
        participant_user_id: participantUserId,
        action_id: actionId,
        action_title: actionRow?.title ?? body.actionTitle ?? null,
        role_in_action: body.roleInAction ?? 'VOLUNTEER',
      })
      .select('*')
      .single()
    if (error) throw new Error(error.message)
    return mapParticipation(data) as T
  }

  throw new Error(`Endpoint non supporté par Supabase: ${method} ${pathname}`)
}
