import { Router } from 'express'
import { prisma } from '../db.js'
import { requireAuth, requireAdmin, optionalAuth } from '../auth.js'
import { requirePermission } from '../permissions.js'
import { HttpError } from '../middleware/error.js'
import { pollCreateSchema, pollUpdateSchema, pollVoteSchema } from '../validation.js'

// Səsvermə: hamı görür, yalnız hesabı olanlar səs verir. Nəticəni səs verən görür (əvvəlcədən təsir etməsin).
// maxChoices — bir nəfər ən çox neçə variant seçir (1 — tək seçim); allowChange — səsini sonra dəyişə bilərmi.
export const pollsRouter = Router()

const withOptions = { options: { orderBy: { position: 'asc' }, include: { _count: { select: { votes: true } } } } }

const isOpen = (poll) => poll.active && (!poll.endsAt || poll.endsAt > new Date())

// Səs verənlərin sayı (çox seçimdə bir nəfərin bir neçə səsi olur — faiz səs verənlərə görə hesablanır)
const voterCounts = async (pollIds) => {
  if (pollIds.length === 0) return {}
  const rows = await prisma.pollVote.groupBy({ by: ['pollId', 'userId'], where: { pollId: { in: pollIds } } })
  return rows.reduce((acc, r) => ({ ...acc, [r.pollId]: (acc[r.pollId] ?? 0) + 1 }), {})
}

const settings = (poll) => ({
  id: poll.id,
  question: poll.question,
  endsAt: poll.endsAt,
  maxChoices: poll.maxChoices,
  allowChange: poll.allowChange,
})

const results = (poll, voters) => ({
  voters: voters ?? 0,
  options: poll.options.map((o) => ({ id: o.id, label: o.label, votes: o._count.votes })),
})

const publicPoll = (poll, myOptionIds, voters) => ({
  ...settings(poll),
  myOptionIds,
  ...(myOptionIds.length
    ? results(poll, voters)
    : { voters: null, options: poll.options.map((o) => ({ id: o.id, label: o.label, votes: null })) }),
})

const myVotes = async (userId, pollIds) => {
  if (!userId || pollIds.length === 0) return []
  return prisma.pollVote.findMany({ where: { userId, pollId: { in: pollIds } }, select: { pollId: true, optionId: true } })
}

pollsRouter.get('/', optionalAuth, async (req, res) => {
  const polls = await prisma.poll.findMany({
    where: { active: true, OR: [{ endsAt: null }, { endsAt: { gt: new Date() } }] },
    orderBy: { createdAt: 'desc' },
    take: 10,
    include: withOptions,
  })
  const ids = polls.map((p) => p.id)
  const [mine, voters] = await Promise.all([myVotes(req.user?.id, ids), voterCounts(ids)])
  res.json({
    polls: polls.map((p) =>
      publicPoll(
        p,
        mine.filter((v) => v.pollId === p.id).map((v) => v.optionId),
        voters[p.id],
      ),
    ),
  })
})

pollsRouter.post('/:id/vote', requireAuth, async (req, res) => {
  const optionIds = pollVoteSchema.parse(req.body)
  const poll = await prisma.poll.findUnique({ where: { id: req.params.id }, include: { options: true } })
  if (!poll) throw new HttpError(404, 'NOT_FOUND', 'Səsvermə tapılmadı.')
  if (!isOpen(poll)) throw new HttpError(409, 'POLL_CLOSED', 'Bu səsvermə bitib.')
  if (optionIds.some((id) => !poll.options.some((o) => o.id === id))) throw new HttpError(400, 'VALIDATION', 'Belə variant yoxdur.')
  if (optionIds.length > poll.maxChoices) {
    throw new HttpError(400, 'POLL_TOO_MANY', `Ən çox ${poll.maxChoices} variant seçmək olar.`)
  }

  await prisma.$transaction(async (tx) => {
    // Eyni anda iki sorğu ilə iki dəfə səs verilməsin — istifadəçinin sətri kilidlənir
    await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${req.user.id} FOR UPDATE`
    const existing = await tx.pollVote.count({ where: { pollId: poll.id, userId: req.user.id } })
    if (existing) {
      if (!poll.allowChange) throw new HttpError(409, 'POLL_VOTED', 'Bu səsvermədə artıq səs vermisən.')
      await tx.pollVote.deleteMany({ where: { pollId: poll.id, userId: req.user.id } })
    }
    await tx.pollVote.createMany({ data: optionIds.map((optionId) => ({ pollId: poll.id, optionId, userId: req.user.id })) })
  })

  const fresh = await prisma.poll.findUniqueOrThrow({ where: { id: poll.id }, include: withOptions })
  const voters = await voterCounts([poll.id])
  res.status(201).json({ poll: publicPoll(fresh, optionIds, voters[poll.id]) })
})

// ---------- Admin ----------

export const adminPollsRouter = Router()
adminPollsRouter.use('/polls', requireAuth, requireAdmin, requirePermission('sesverme'))

const adminPoll = (poll, voters) => ({
  ...settings(poll),
  active: poll.active,
  open: isOpen(poll),
  createdAt: poll.createdAt,
  ...results(poll, voters),
})

const sendPoll = async (res, poll, status = 200) => {
  const voters = await voterCounts([poll.id])
  res.status(status).json({ poll: adminPoll(poll, voters[poll.id]) })
}

adminPollsRouter.get('/polls', async (req, res) => {
  const polls = await prisma.poll.findMany({ orderBy: { createdAt: 'desc' }, include: withOptions })
  const voters = await voterCounts(polls.map((p) => p.id))
  res.json({ polls: polls.map((p) => adminPoll(p, voters[p.id])) })
})

adminPollsRouter.post('/polls', async (req, res) => {
  const { question, options, endsAt, maxChoices, allowChange } = pollCreateSchema.parse(req.body)
  const poll = await prisma.poll.create({
    data: { question, endsAt, maxChoices, allowChange, options: { create: options.map((label, position) => ({ label, position })) } },
    include: withOptions,
  })
  await sendPoll(res, poll, 201)
})

// Sual, variantlar və seçim sayı sonradan dəyişmir — verilmiş səslərin mənası dəyişməsin.
// Dəyişən: aktivlik, bitmə vaxtı (uzatmaq / qısaltmaq / müddətsiz), səsi dəyişmək icazəsi.
adminPollsRouter.patch('/polls/:id', async (req, res) => {
  const data = pollUpdateSchema.parse(req.body)
  const poll = await prisma.poll.update({ where: { id: req.params.id }, data, include: withOptions })
  await sendPoll(res, poll)
})

adminPollsRouter.delete('/polls/:id', async (req, res) => {
  await prisma.poll.delete({ where: { id: req.params.id } })
  res.status(204).end()
})
