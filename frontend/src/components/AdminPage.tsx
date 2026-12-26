import { useCallback, useEffect, useMemo, useState } from 'react'
import { useApi } from '../hooks/useApi'
import { I18N } from '../types/i18n'
import type { ActionStatus, CharityAction, Donation, Locale, Organization, User } from '../types'
import { Alert, Loader } from './Header'
import '../styles/AdminPage.css'

interface AdminPageProps {
  locale: Locale
}

interface AdminOverview {
  users: User[]
  organizations: Organization[]
  actions: CharityAction[]
  donations: Donation[]
}

const emptyOverview: AdminOverview = { users: [], organizations: [], actions: [], donations: [] }

const labels = {
  fr: {
    overview: 'Vue d’ensemble',
    subtitle: 'Pilotez les organisations, les campagnes et les dons depuis un seul espace.',
    members: 'Utilisateurs inscrits',
    organizations: 'Organisations',
    activeCampaigns: 'Campagnes actives',
    collected: 'Dons confirmés',
    review: 'À examiner',
    reviewDescription: 'Vérifiez les informations avant d’approuver une organisation.',
    viewAll: 'Actualiser',
    emptyTitle: 'Tout est à jour',
    emptyText: 'Aucune organisation n’attend votre validation.',
    contact: 'Contact principal',
    approve: 'Approuver',
    approving: 'Validation…',
    approved: 'Organisation approuvée.',
    status: 'En attente',
    openWorkspace: 'Espace administrateur',
    live: 'Données en direct',
    campaigns: 'campagnes',
  },
  ar: {
    overview: 'نظرة عامة',
    subtitle: 'أدر الجمعيات والحملات والتبرعات من مساحة واحدة.',
    members: 'المستخدمون المسجلون',
    organizations: 'الجمعيات',
    activeCampaigns: 'الحملات النشطة',
    collected: 'التبرعات المؤكدة',
    review: 'بانتظار المراجعة',
    reviewDescription: 'تحقق من المعلومات قبل قبول الجمعية.',
    viewAll: 'تحديث',
    emptyTitle: 'كل شيء محدّث',
    emptyText: 'لا توجد جمعيات بانتظار موافقتك.',
    contact: 'جهة الاتصال الرئيسية',
    approve: 'موافقة',
    approving: 'جارٍ القبول…',
    approved: 'تم قبول الجمعية.',
    status: 'قيد الانتظار',
    openWorkspace: 'مساحة الإدارة',
    live: 'بيانات مباشرة',
    campaigns: 'حملات',
  },
} as const

function isActiveAction(status: ActionStatus) {
  return status === 'OPEN' || status === 'ACTIVE'
}

export function AdminPage({ locale }: AdminPageProps) {
  const t = I18N[locale]
  const copy = labels[locale]
  const { call, error, setError } = useApi()
  const [overview, setOverview] = useState<AdminOverview>(emptyOverview)
  const [isLoading, setIsLoading] = useState(true)
  const [isRefreshing, setIsRefreshing] = useState(false)
  const [busyOrgId, setBusyOrgId] = useState<number | null>(null)
  const [success, setSuccess] = useState('')

  const loadDashboard = useCallback(async (refresh = false) => {
    setIsLoading(!refresh)
    setIsRefreshing(refresh)
    setSuccess('')
    try {
      const [users, organizations, actions, donations] = await Promise.all([
        call<User[]>('/users'),
        call<Organization[]>('/organizations'),
        call<CharityAction[]>('/charity-actions'),
        call<Donation[]>('/donations'),
      ])
      setOverview({ users, organizations, actions, donations })
    } catch {
      // useApi exposes the request error to the page.
    } finally {
      setIsLoading(false)
      setIsRefreshing(false)
    }
  }, [call])

  useEffect(() => {
    const timeoutId = window.setTimeout(() => void loadDashboard(), 0)
    return () => window.clearTimeout(timeoutId)
  }, [loadDashboard])

  const pendingOrgs = useMemo(
    () => overview.organizations.filter((org) => org.status === 'PENDING'),
    [overview.organizations],
  )
  const activeCampaignCount = overview.actions.filter((action) => isActiveAction(action.status)).length
  const totalDonations = overview.donations
    .filter((donation) => ['CONFIRMED', 'COMPLETED'].includes(donation.status.toUpperCase()))
    .reduce((total, donation) => total + Number(donation.amount || 0), 0)
  const money = new Intl.NumberFormat(locale === 'ar' ? 'ar-MA' : 'fr-MA', {
    style: 'currency',
    currency: 'MAD',
    maximumFractionDigits: 0,
  }).format(totalDonations)

  async function approveOrg(orgId: number) {
    setBusyOrgId(orgId)
    setSuccess('')
    setError('')
    try {
      await call(`/organizations/${orgId}/approve?superAdminApproved=true`, { method: 'PUT' })
      setSuccess(copy.approved)
      await loadDashboard(true)
    } catch {
      // useApi exposes the request error to the page.
    } finally {
      setBusyOrgId(null)
    }
  }

  const stats = [
    { label: copy.members, value: overview.users.length.toLocaleString(locale), icon: '♙', tone: 'blue' },
    { label: copy.organizations, value: overview.organizations.length.toLocaleString(locale), icon: '⌂', tone: 'teal' },
    { label: copy.activeCampaigns, value: activeCampaignCount.toLocaleString(locale), icon: '✳', tone: 'violet' },
    { label: copy.collected, value: money, icon: '↗', tone: 'amber' },
  ]

  return (
    <main className="admin-page" dir={locale === 'ar' ? 'rtl' : 'ltr'}>
      <header className="admin-heading">
        <div>
          <p className="admin-eyebrow"><span className="admin-eyebrow-dot" />{copy.openWorkspace}</p>
          <h1>{t.adminPanel}</h1>
          <p className="admin-subtitle">{copy.subtitle}</p>
        </div>
        <div className="admin-heading-actions">
          <span className="admin-live-pill"><span />{copy.live}</span>
          <button className="admin-refresh-button" onClick={() => void loadDashboard(true)} disabled={isRefreshing}>
            <span aria-hidden="true">↻</span> {copy.viewAll}
          </button>
        </div>
      </header>

      {error && <Alert type="error" message={error} onClose={() => setError('')} />}
      {success && <Alert type="success" message={success} onClose={() => setSuccess('')} />}

      {isLoading ? <Loader message={t.loading} /> : (
        <>
          <section className="admin-stats-grid" aria-label={copy.overview}>
            {stats.map((stat) => (
              <article className="admin-stat-card" key={stat.label}>
                <div className={`admin-stat-icon admin-tone-${stat.tone}`} aria-hidden="true">{stat.icon}</div>
                <div className="admin-stat-copy">
                  <span className="admin-stat-label">{stat.label}</span>
                  <strong className="admin-stat-value">{stat.value}</strong>
                </div>
                <span className="admin-stat-mark" aria-hidden="true">↗</span>
              </article>
            ))}
          </section>

          <section className="admin-review-panel">
            <div className="admin-section-heading">
              <div className="admin-section-title-wrap">
                <span className="admin-section-icon" aria-hidden="true">✓</span>
                <div>
                  <h2>{copy.review}</h2>
                  <p>{copy.reviewDescription}</p>
                </div>
              </div>
              <span className="admin-count-pill">{pendingOrgs.length}</span>
            </div>

            {pendingOrgs.length === 0 ? (
              <div className="admin-empty-state">
                <div className="admin-empty-icon" aria-hidden="true">✓</div>
                <h3>{copy.emptyTitle}</h3>
                <p>{copy.emptyText}</p>
              </div>
            ) : (
              <div className="admin-org-grid">
                {pendingOrgs.map((org) => (
                  <article className="admin-org-card" key={org.id}>
                    <div className="admin-org-card-top">
                      <div className="admin-org-avatar" aria-hidden="true">
                        {org.name.trim().charAt(0).toLocaleUpperCase(locale)}
                      </div>
                      <span className="admin-status-pill"><span />{copy.status}</span>
                    </div>
                    <h3>{org.name}</h3>
                    <p className="admin-org-mission">{org.mission || org.description || t.noData}</p>
                    <div className="admin-org-details">
                      <span><i aria-hidden="true">⌖</i>{org.legalAddress || t.noData}</span>
                      <span><i aria-hidden="true">▤</i>{org.taxIdentificationNumber || t.noData}</span>
                    </div>
                    <div className="admin-contact-block">
                      <span className="admin-contact-label">{copy.contact}</span>
                      <strong>{org.primaryContactName || t.noData}</strong>
                      <span>{org.primaryContactEmail || t.noData}</span>
                      {org.primaryContactPhone && <span>{org.primaryContactPhone}</span>}
                    </div>
                    <button
                      className="admin-approve-button"
                      onClick={() => void approveOrg(org.id)}
                      disabled={busyOrgId !== null}
                    >
                      {busyOrgId === org.id ? copy.approving : <><span aria-hidden="true">✓</span>{copy.approve}</>}
                    </button>
                  </article>
                ))}
              </div>
            )}
          </section>

          <footer className="admin-dashboard-footer">
            <span>{overview.actions.length.toLocaleString(locale)} {copy.campaigns}</span>
            <span>{t.brand} · Administration</span>
          </footer>
        </>
      )}
    </main>
  )
}
