import { config } from './config.js'
import { createApp } from './app.js'
import { prisma } from './db.js'
import { notifyOpenVisits } from './open-visits.js'

const server = createApp().listen(config.PORT, () => {
  console.log(`DırDır API işləyir: http://localhost:${config.PORT}/api/health`)
})

// Server oyaq olanda hər 10 dəqiqədən bir: 23:00-dan sonra bağlanmamış sifariş varsa — adminlərə email (gündə bir dəfə).
// Server yatıbsa, GitHub Actions cədvəli onu oyadıb eyni yoxlamanı çağırır (.github/workflows/open-visits.yml).
const openVisitsTimer = setInterval(() => {
  notifyOpenVisits().catch((err) => console.error('Bağlanmamış sifariş yoxlaması alınmadı:', err.message))
}, 10 * 60 * 1000)
openVisitsTimer.unref()

// Hostinq serveri dayandıranda açıq bağlantıları səliqə ilə bağlayırıq.
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    clearInterval(openVisitsTimer)
    server.close(async () => {
      await prisma.$disconnect()
      process.exit(0)
    })
  })
}
