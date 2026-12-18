/**
 * Background Check Disclosure for Pace Drivers, with empty signature lines.
 *
 * This is the FCRA form drivers sign in Provven before an MVR is ordered
 * (`BackgroundCheckDisclosure`). Pace sends this PDF from Adobe. The in-app
 * Download PDF only appears after a signature, so this script prints the
 * same text with empty lines.
 *
 *   npx tsx scripts/print-blank-background-release.tsx
 */
import { writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import React from 'react'
import { Document, Page, StyleSheet, Text, View, renderToBuffer, type DocumentProps } from '@react-pdf/renderer'

const COMPANY = 'Pace Drivers'

const STATE_NOTICES = [
  {
    state: 'California',
    text: 'You may view the file that the background check company has for you and order a copy of the file upon submitting proper identification and paying copying costs by coming to their offices during normal business hours and on reasonable notice, or by certified mail. You may also ask for a file summary by telephone.',
  },
  {
    state: 'Maine',
    text: 'If you ask us, you have the right to know whether the company ordered an investigative consumer report on you. You may request the name, address, and telephone number of the nearest office for the background check company within 5 business days of our receipt of your request. You have the right to ask the background check company for a free copy of the report.',
  },
  {
    state: 'Maryland',
    text: 'If the company obtains credit history information on you, it will be used to evaluate whether you would present an unacceptable risk of theft or other dishonest behavior in the job for which you are being considered.',
  },
  {
    state: 'Massachusetts / New Jersey',
    text: 'If you submit a request to us in writing, you have the right to know whether the company ordered an investigative consumer report from the background check company. You may inspect and order a free copy of the report by contacting the background check company.',
  },
  {
    state: 'Minnesota',
    text: 'If you submit a request to us in writing, you have the right to get from the company a complete and accurate disclosure of the nature and scope of the consumer report or investigative consumer report ordered, if any.',
  },
  {
    state: 'New York',
    text: 'If you submit a request to us in writing, you have the right to know whether the company ordered a consumer report or investigative consumer report, and you will be provided with the name and address of the background check company. You may inspect and order a free copy of the reports. By signing, you certify you have received a copy of Article 23A of the New York Correction Law.',
  },
  {
    state: 'Oregon',
    text: 'If the company obtains credit history information on you, it will be used to evaluate whether you would present an unacceptable risk of theft or other dishonest behavior.',
  },
  {
    state: 'Washington State',
    text: 'If you submit a request in writing, you have the right to get a complete and accurate disclosure of the nature and scope of the investigative consumer report ordered, if any. You also have the right to ask the background check company for a written summary of your rights under the Washington Fair Credit Reporting Act.',
  },
]

const FCRA_RIGHTS = [
  'You must be told if information in your file has been used against you.',
  'You have the right to know what is in your file.',
  'You have the right to ask for a credit score.',
  'You have the right to dispute incomplete or inaccurate information.',
  'Consumer reporting agencies must correct or delete inaccurate, incomplete, or unverifiable information within 30 days.',
  'Consumer reporting agencies may not report outdated negative information (generally 7 years old, or bankruptcies more than 10 years old).',
  'Access to your file is limited to people with a valid need.',
  'You must give your consent for reports to be provided to employers. Note: Written consent is generally not required in the trucking industry per FMCSA regulations.',
  'You may limit "prescreened" offers of credit and insurance.',
  'You have the right to place a "security freeze" on your credit report.',
  'You may seek damages from violators of the FCRA.',
  'Identity theft victims and active duty military personnel have additional rights.',
]

const styles = StyleSheet.create({
  page: {
    paddingTop: 28,
    paddingBottom: 48,
    paddingHorizontal: 36,
    fontFamily: 'Helvetica',
    fontSize: 9,
    color: '#1e293b',
    lineHeight: 1.4,
  },
  banner: {
    backgroundColor: '#173150',
    color: '#f4f1ea',
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: 10,
  },
  eyebrow: {
    fontSize: 8,
    letterSpacing: 1.2,
    textTransform: 'uppercase',
    color: '#f4f1ea',
  },
  title: {
    fontSize: 16,
    fontFamily: 'Helvetica-Bold',
    marginTop: 3,
    color: '#f4f1ea',
  },
  subtitle: {
    fontSize: 9,
    marginTop: 2,
    color: '#f4f1ea',
  },
  ember: { height: 3, backgroundColor: '#f15a2b', marginBottom: 10 },
  sectionTitle: {
    fontFamily: 'Helvetica-Bold',
    fontSize: 11,
    color: '#173150',
    marginBottom: 4,
    marginTop: 8,
  },
  body: { fontSize: 9, marginBottom: 6 },
  strong: { fontFamily: 'Helvetica-Bold' },
  notice: { marginBottom: 5 },
  noticeState: { fontFamily: 'Helvetica-Bold', fontSize: 9 },
  bullet: { marginBottom: 2, paddingLeft: 8 },
  fine: { fontSize: 8, color: '#475569', marginTop: 3 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', marginTop: 4 },
  field: { width: '48%', marginRight: '2%', marginBottom: 8 },
  fieldLabel: { fontSize: 7, color: '#475569', marginBottom: 2 },
  line: { borderBottomWidth: 1, borderBottomColor: '#173150', height: 14 },
  warn: { fontSize: 8, marginTop: 6, color: '#475569' },
  signRow: { flexDirection: 'row', marginTop: 8 },
  signCol: { width: '48%', marginRight: '4%' },
  footer: {
    position: 'absolute',
    bottom: 18,
    left: 36,
    right: 36,
    fontSize: 7,
    color: '#64748b',
    borderTopWidth: 0.5,
    borderTopColor: '#e2e8f0',
    paddingTop: 4,
  },
})

function BlankDisclosure() {
  return (
    <Document title="Background Check Disclosure" author="Provven">
      <Page size="LETTER" style={styles.page}>
        <View style={styles.banner}>
          <Text style={styles.eyebrow}>{COMPANY}</Text>
          <Text style={styles.title}>Background Check Disclosure</Text>
          <Text style={styles.subtitle}>Pursuant to the Fair Credit Reporting Act (FCRA)</Text>
        </View>
        <View style={styles.ember} />

        <Text style={styles.sectionTitle}>1. Disclosure</Text>
        <Text style={styles.body}>
          In the interest of maintaining the safety and security of our customers, employees, and property,{' '}
          <Text style={styles.strong}>{COMPANY}</Text> will order an investigative or a consumer report (a background report) on you in connection with your employment application, and if you are hired, or already work for the company, an additional background report(s) may be ordered for employment purposes if necessary.
        </Text>
        <Text style={styles.body}>
          The background check report will be conducted by an outside agency:{' '}
          <Text style={styles.strong}>Key Background Screening, Inc.</Text> — Website: keybackground.com — 3711 Chester Ave., Cleveland, OH 44114 — 1-800-648-6148
        </Text>
        <Text style={styles.body}>
          The background report may contain information concerning your character, general reputation, personal characteristics, mode of living, and credit standing. The types of information that may be obtained include but are not limited to: Social Security number verification; criminal, public, educational, and driving records checks; verification of prior employment; reference, licensing, and certification checks; drug and medical testing results.
        </Text>
        <Text style={styles.body}>
          The information may be obtained from private and public record sources, including personal interviews with your associates, friends, and neighbors.
        </Text>

        <Text style={styles.sectionTitle}>2. State Law Notices</Text>
        <Text style={styles.fine}>If you live or work in any of the states below, additional rights apply.</Text>
        {STATE_NOTICES.map((notice) => (
          <View key={notice.state} style={styles.notice} wrap={false}>
            <Text style={styles.noticeState}>{notice.state}</Text>
            <Text>{notice.text}</Text>
          </View>
        ))}

        <Text style={styles.sectionTitle}>3. Summary of Your Rights Under the FCRA</Text>
        {FCRA_RIGHTS.map((right) => (
          <Text key={right} style={styles.bullet}>
            • {right}
          </Text>
        ))}
        <Text style={styles.fine}>
          For more information visit www.consumerfinance.gov/learnmore or write to the Consumer Financial Protection Bureau, 1700 G Street N.W., Washington, DC 20552.
        </Text>

        <Text style={styles.sectionTitle}>4. Authorization</Text>
        <Text style={styles.body}>
          After carefully reading this Background Check Disclosure and Authorization form, I authorize{' '}
          <Text style={styles.strong}>{COMPANY}</Text> to order my background report, including investigative or consumer report. I also authorize all relevant agencies and entities to disclose to Key Background Screening, Inc. all information about or concerning me, including but not limited to my past or present employers, educational institutions, law enforcement agencies, motor vehicle record agencies, and all other public and private repositories of information.
        </Text>
        <Text style={styles.body}>
          I agree that a copy of this form is valid like the signed original. I certify that all personal information I have provided is true and correct.
        </Text>

        <View style={styles.grid}>
          {[
            'First Name',
            'Last Name',
            "Driver's License Number",
            'DL State Issued',
            'Date of Birth',
            'Current Address',
            'City',
            'State',
            'ZIP Code',
            'Email Address',
            'Phone Number',
            'Social Security Number',
          ].map((label) => (
            <View key={label} style={styles.field} wrap={false}>
              <Text style={styles.fieldLabel}>{label}</Text>
              <View style={styles.line} />
            </View>
          ))}
        </View>

        <Text style={styles.warn}>
          If you live or work in California, Minnesota, or Oklahoma, you are entitled to a free copy of your background check report. Contact Key Background Screening at 1-800-648-6148 to request your copy.
        </Text>

        <Text style={styles.sectionTitle}>Signature</Text>
        <View style={styles.signRow}>
          <View style={styles.signCol}>
            <Text style={styles.fieldLabel}>Full legal name</Text>
            <View style={styles.line} />
          </View>
          <View style={styles.signCol}>
            <Text style={styles.fieldLabel}>Date</Text>
            <View style={styles.line} />
          </View>
        </View>

        <Text style={styles.footer} fixed>
          Key Background Screening, Inc. — 3711 Chester Ave., Cleveland OH 44114 — keybackground.com
        </Text>
      </Page>
    </Document>
  )
}

async function main() {
  const out = process.argv[2] ?? resolve('docs/blank-background-check-disclosure.pdf')
  const buffer = await renderToBuffer(React.createElement(BlankDisclosure) as unknown as React.ReactElement<DocumentProps>)
  writeFileSync(out, buffer)
  console.log(`Wrote ${out} (${buffer.length} bytes)`)
}

main().catch((error: unknown) => {
  console.error(error)
  process.exit(1)
})
