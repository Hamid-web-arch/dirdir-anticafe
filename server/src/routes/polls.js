import { Router } from 'express'
import { Prisma } from '@prisma/client'
import { prisma } from '../db.js'
import { requireAuth, requireAdmin, optionalAuth } from '../auth.js'
import { requirePermission } from '../permissions.js'
import { HttpError } from '../middleware/error.js'
import { pollCreateSchema, pollUpdateSchema, pollVoteSchema } from '../validation.js'

// Səsvermə: hamı görür, yalnız hesabı olanlar səs verir. Nəticəni səs verən görür (əvvəlcədən təsir etməsin).
export const pollsRouter = Router()

const withOptions = { options: { orderBy: { position: 'asc' }, include: { _count: { select: { votes: true } } } } }

const isOpen = (poll) => poll.active && (!poll.endsAt || poll.endsAt > new Date())

const results = (poll) => ({
  total: poll.options.reduce((sum, o) => sum + o._count.votes, 0),
  options: poll.options.map((o) => ({ id: o.id, label: o.label, votes: o._count.votes })),
})

const publicPoll = (poll, myOptionId) => ({
  id: poll.id,
  question: poll.question,
  endsAt: poll.endsAt,
  myOptionId: myOptionId ?? null,
  ...(myOptionId
    ? results(poll)
    : { total: null, options: poll.options.map((o) => ({ id: o.id, label: o.label, votes: null })) }),
})

pollsRouter.get('/', optionalAuth, async (req, res) => {
  const polls = await prisma.poll.findMany({
    where: { active: true, OR: [{ endsAt: null }, { endsAt: { gt: new Date() } }] },
    orderBy: { createdAt: 'desc' },
    take: 10,
    include: withOptions,
  })
  const mine = req.user
    ? await prisma.pollVote.findMany({ where: { userId: req.user.id, pollId: { in: polls.map((p) => p.id) } } })
    : []
  res.json({ polls: polls.map((p) => publicPoll(p, mine.find((v) => v.pollId === p.id)?.optionId)) })
})

pollsRouter.post('/:id/vote', requireAuth, async (req, res) => {
  const { optionId } = pollVoteSchema.parse(req.body)
  const poll = await prisma.poll.findUnique({ where: { id: req.params.id }, include: { options: true } })
  if (!poll) throw new HttpError(404, 'NOT_FOUND', 'Səsvermə tapılmadı.')
  if (!isOpen(poll)) throw new HttpError(409, 'POLL_CLOSED', 'Bu səsvermə bitib.')
  if (!poll.options.some((o) => o.id === optionId)) throw new HttpError(400, 'VALIDATION', 'Belə variant yoxdur.')
  try {
    await prisma.pollVote.create({ data: { pollId: poll.id, optionId, userId: req.user.id } })
  } catch (err) {
    // Eyni anda iki sorğu gəlsə də bazadakı unikal qayda ikinci səsi buraxmır
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
      throw new HttpError(409, 'POLL_VOTED', 'Bu səsvermədə artıq səs vermisən.')
    }
    throw err
  }
  const fresh = await prisma.poll.findUniqueOrThrow({ where: { id: poll.id }, include: withOptions })
  res.status(201).json({ poll: publicPoll(fresh, optionId) })
})

// ---------- Admin ----------

export const adminPollsRouter = Router()
adminPollsRouter.use('/polls', requireAuth, requireAdmin, requirePermission('sesverme'))

const adminPoll = (poll) => ({
  id: poll.id,
  question: poll.question,
  active: poll.active,
  open: isOpen(poll),
  endsAt: poll.endsAt,
  createdAt: poll.createdAt,
  ...results(poll),
})

adminPollsRouter.get('/polls', async (req, res) => {
  const polls = await prisma.poll.findMany({ orderBy: { createdAt: 'desc' }, include: withOptions })
  res.json({ polls: polls.map(adminPoll) })
})

adminPollsRouter.post('/polls', async (req, res) => {
  const { question, options, endsAt } = pollCreateSchema.parse(req.body)
  const poll = await prisma.poll.create({
    data: { question, endsAt, options: { create: options.map((label, position) => ({ label, position })) } },
    include: withOptions,
  })
  res.status(201).json({ poll: adminPoll(poll) })
})

// Variantlar sonradan dəyişmir — verilmiş səslərin mənası dəyişməsin
adminPollsRouter.patch('/polls/:id', async (req, res) => {
  const data = pollUpdateSchema.parse(req.body)
  const poll = await prisma.poll.update({ where: { id: req.params.id }, data, include: withOptions })
  res.json({ poll: adminPoll(poll) })
})

adminPollsRouter.delete('/polls/:id', async (req, res) => {
  await prisma.poll.delete({ where: { id: req.params.id } })
  res.status(204).end()
})
