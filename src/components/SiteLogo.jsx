import { business } from '../data/business.js'
import { useNewYear } from '../lib/site.js'

// Saytın loqosu: Yeni il rejimi açıqdırsa Yeni il loqosu, yoxsa adi loqo.
// Yeni il loqosu şapka və qar dənələrinə görə bir az böyük göstərilir — newYearClass.
export default function SiteLogo({ alt = 'DırDır Anticafe', className = '', newYearClass = '' }) {
  const newYear = useNewYear()
  const logo = newYear ? business.newYearLogo : business.logo
  return (
    <img
      src={logo.src}
      alt={alt}
      width={logo.width}
      height={logo.height}
      className={`${className} ${newYear ? newYearClass : ''}`.trim()}
    />
  )
}
