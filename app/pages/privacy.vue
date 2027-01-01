<template>
  <UContainer class="px-4 py-6">
    <div class="mx-auto max-w-4xl">
      <PageHeader
        :title="t('common.privacy_policy')"
        description="Last Updated: December 31, 2026"
        class="mb-12"
      />
      <div class="space-y-12 wrap-break-word">
        <!-- INTRODUCTION -->
        <section>
          <h2 class="mb-4 text-2xl font-bold">1. Introduction</h2>
          <p class="mb-4 leading-relaxed">
            Welcome to TarkovTracker ("we", "us", "our", or "Service"). This Privacy Policy
            describes how we collect, use, store, share, and protect your personal information when
            you use our Service accessible through tarkovtracker.org and any associated domains,
            applications, or APIs.
          </p>
          <p class="mb-4 leading-relaxed">
            TarkovTracker is a free, open-source, community-driven progress tracking application for
            Escape from Tarkov, operated by volunteers and maintained by contributors. As a
            volunteer-run project, we take your privacy seriously but acknowledge that we operate
            with limited resources and cannot guarantee absolute security or error-free operations.
          </p>
          <p class="leading-relaxed">
            By using our Service, you agree to the collection and use of information in accordance
            with this Privacy Policy. If you do not agree with our policies and practices, please do
            not use our Service.
          </p>
        </section>
        <!-- INFORMATION WE COLLECT -->
        <section>
          <h2 class="mb-4 text-2xl font-bold">2. Information We Collect</h2>
          <h3 class="mt-6 mb-3 text-xl font-semibold">2.1 Information You Provide Directly</h3>
          <p class="mb-4 leading-relaxed">
            When you create an account or use our Service, we may collect:
          </p>
          <ul class="mb-4 ml-6 list-disc space-y-2">
            <li class="leading-relaxed">
              <strong>Authentication Information:</strong>
              Email address, username, and profile information provided by third-party OAuth
              providers (Twitch, Discord, Google, GitHub, etc.)
            </li>
            <li class="leading-relaxed">
              <strong>Profile Data:</strong>
              Display name, avatar/profile picture, and any other information you choose to add to
              your profile
            </li>
            <li class="leading-relaxed">
              <strong>Game Progress Data:</strong>
              Quest completions, hideout upgrade status, player level information, faction progress,
              and game mode selections (PvP/PvE/Seasonal)
            </li>
            <li class="leading-relaxed">
              <strong>Team Collaboration Data:</strong>
              Team names, team memberships, shared progress information, and team-related
              communications
            </li>
            <li class="leading-relaxed">
              <strong>User-Generated Content:</strong>
              Any content you voluntarily submit, post, or transmit through the Service
            </li>
            <li class="leading-relaxed">
              <strong>Supporter & Payment Data:</strong>
              If you make a contribution or subscribe, our third-party payment processor (Stripe)
              handles your payment. We do not store your full card number; we retain limited records
              such as your supporter status, tier, contribution history, and a processor customer or
              transaction identifier needed to manage perks, renewals, refunds, and disputes
            </li>
            <li class="leading-relaxed">
              <strong>Imported Game Log Files:</strong>
              If you use the EFT log import feature, your game log files are processed entirely
              locally in your browser. They are never uploaded to or stored on our servers; only the
              extracted progress data you choose to save is sent to us, and the name of your current
              map if you share your position with your team
            </li>
            <li class="leading-relaxed">
              <strong>In-Game Map Position:</strong>
              If you connect your Escape from Tarkov screenshots folder, your browser reads the file
              names and times of new screenshots to place you on the map. The images are not
              uploaded. Your position stays in your browser unless you turn on position sharing for
              a team (see Section 5.3)
            </li>
          </ul>
          <h3 class="mt-6 mb-3 text-xl font-semibold">2.2 Information Collected Automatically</h3>
          <p class="mb-4 leading-relaxed">
            When you access our Service, we automatically collect certain technical information:
          </p>
          <ul class="mb-4 ml-6 list-disc space-y-2">
            <li class="leading-relaxed">
              <strong>Usage Data:</strong>
              Pages visited, features used, time spent on the Service, interaction patterns, and
              frequency of use
            </li>
            <li class="leading-relaxed">
              <strong>Device Information:</strong>
              Browser type and version, operating system, device type, screen resolution, and
              language preferences
            </li>
            <li class="leading-relaxed">
              <strong>Log Data:</strong>
              Access times, referring/exit pages, and error logs. Your IP address otherwise appears
              only in transient access logs maintained by our hosting providers (Cloudflare) under
              their own privacy policies. Where we retain account-linked IP records, we store a
              one-way keyed hash (HMAC-SHA256) of the IP address along with your browser User-Agent
              string — never the raw IP address. As limited exceptions, we store the raw IP address
              with your User-Agent in account-deletion rate-limit records (retained for up to 90
              days) and in administrative audit logs, solely for abuse prevention and security
              auditing
            </li>
            <li class="leading-relaxed">
              <strong>API Access Data:</strong>
              API tokens, request timestamps, endpoints accessed, client User-Agent strings, and
              rate limit information
            </li>
            <li class="leading-relaxed">
              <strong>Cookies and Similar Technologies:</strong>
              Session identifiers, authentication tokens, preference settings, and, if you allow
              analytics, analytics cookies or similar browser storage
            </li>
            <li class="leading-relaxed">
              <strong>Analytics Data:</strong>
              If you opt in to analytics, Google Analytics and Microsoft Clarity may collect page
              views, approximate location, device and browser details, referral information, clicks,
              scroll behavior, session replay data, and engagement metrics to help us understand how
              the Service is used
            </li>
          </ul>
          <p class="leading-relaxed">
            Your analytics preference applies to Google Analytics and Microsoft Clarity. If we
            introduce advertising or other monetization technologies in the future, we will update
            this Privacy Policy and request any additional consent required before enabling those
            services where applicable.
          </p>
          <h3 class="mt-6 mb-3 text-xl font-semibold">2.3 Information from Third-Party Sources</h3>
          <p class="mb-4 leading-relaxed">
            We receive information from third-party services you choose to connect with:
          </p>
          <ul class="mb-4 ml-6 list-disc space-y-2">
            <li class="leading-relaxed">
              <strong>OAuth Providers:</strong>
              Profile information, email addresses, and authentication tokens from Twitch, Discord,
              Google, GitHub, or other supported providers. Some providers (such as Discord) require
              us to request your email address to uniquely identify your account — we use it for
              authentication, account recovery, and the service-related email communications
              described in this policy (technical notices, security alerts, support messages, and
              policy-change notices). We do not send marketing email
            </li>
            <li class="leading-relaxed">
              <strong>Game Data Sources:</strong>
              Public game information from tarkov.dev API, Escape from Tarkov Wiki, and community
              databases (no personal player data)
            </li>
          </ul>
        </section>
        <!-- HOW WE USE YOUR INFORMATION -->
        <section>
          <h2 class="mb-4 text-2xl font-bold">3. How We Use Your Information</h2>
          <p class="mb-4 leading-relaxed">
            We use the collected information for the following purposes:
          </p>
          <ul class="mb-4 ml-6 list-disc space-y-2">
            <li class="leading-relaxed">
              <strong>Service Provision:</strong>
              To provide, operate, maintain, and improve the core functionality of TarkovTracker,
              including progress tracking, team collaboration, and data synchronization
            </li>
            <li class="leading-relaxed">
              <strong>Authentication & Security:</strong>
              To verify your identity, maintain session security, prevent unauthorized access, and
              protect against fraudulent or abusive activity
            </li>
            <li class="leading-relaxed">
              <strong>Personalization:</strong>
              To customize your experience, remember your preferences, display your progress data,
              and provide game mode-specific features
            </li>
            <li class="leading-relaxed">
              <strong>Communication:</strong>
              To send you technical notices, updates, security alerts, and support messages (we do
              not send marketing emails)
            </li>
            <li class="leading-relaxed">
              <strong>Analytics & Improvement:</strong>
              To analyze usage patterns, identify bugs, understand feature adoption, and improve
              Service performance, including through Google Analytics and Microsoft Clarity when you
              consent to optional analytics collection
            </li>
            <li class="leading-relaxed">
              <strong>Legal Compliance:</strong>
              To comply with legal obligations, enforce our Terms of Service, respond to legal
              requests, and protect our rights and the rights of others
            </li>
            <li class="leading-relaxed">
              <strong>Feature Development:</strong>
              To develop new features, test experimental functionality, and enhance existing
              capabilities based on user feedback
            </li>
          </ul>
        </section>
        <!-- DATA STORAGE AND SECURITY -->
        <section>
          <h2 class="mb-4 text-2xl font-bold">4. Data Storage and Security</h2>
          <h3 class="mt-6 mb-3 text-xl font-semibold">4.1 Where We Store Your Data</h3>
          <p class="mb-4 leading-relaxed">
            Your data is stored and processed using third-party infrastructure providers:
          </p>
          <ul class="mb-4 ml-6 list-disc space-y-2">
            <li class="leading-relaxed">
              <strong>Supabase:</strong>
              Database storage, authentication services, and real-time synchronization (hosted on
              AWS infrastructure in multiple regions)
            </li>
            <li class="leading-relaxed">
              <strong>Cloudflare Pages & Workers:</strong>
              Web hosting, content delivery network (CDN), static asset serving, API request
              handling, and edge key-value caching. Edge caches hold public, precomputed game data
              with a 7-day retention; shared profile and team responses (display names, progress,
              and identifiers) are cached for only a few seconds to serve concurrent requests
            </li>
            <li class="leading-relaxed">
              <strong>OAuth Providers:</strong>
              Authentication credentials managed by Twitch, Discord, Google, GitHub, or other
              connected providers
            </li>
          </ul>
          <h3 class="mt-6 mb-3 text-xl font-semibold">4.2 Security Measures</h3>
          <p class="mb-4 leading-relaxed">
            We implement reasonable technical and organizational measures to protect your personal
            information:
          </p>
          <ul class="mb-4 ml-6 list-disc space-y-2">
            <li class="leading-relaxed">
              Encryption in transit using HTTPS/TLS protocols for all data transmission
            </li>
            <li class="leading-relaxed">
              Encryption at rest for sensitive data stored in our databases
            </li>
            <li class="leading-relaxed">
              Secure authentication using industry-standard OAuth 2.0 protocols
            </li>
            <li class="leading-relaxed">
              Access controls and authentication requirements for administrative functions
            </li>
            <li class="leading-relaxed">
              Regular security updates and dependency management for open-source components
            </li>
            <li class="leading-relaxed">
              Rate limiting and abuse prevention mechanisms to protect against attacks
            </li>
          </ul>
          <h3 class="mt-6 mb-3 text-xl font-semibold">4.3 Security Limitations & Disclaimers</h3>
          <p class="mb-4 leading-relaxed">
            <strong>IMPORTANT:</strong>
            As a volunteer-operated, open-source project with limited resources, we must be
            transparent about our limitations:
          </p>
          <ul class="mb-4 ml-6 list-disc space-y-2">
            <li class="leading-relaxed">
              We
              <strong>cannot guarantee</strong>
              absolute security or 24/7 monitoring of our systems
            </li>
            <li class="leading-relaxed">
              We
              <strong>do not warrant</strong>
              that our Service is immune to unauthorized access, data breaches, or security
              vulnerabilities
            </li>
            <li class="leading-relaxed">
              Security incidents may occur despite our best efforts, and response times may vary
              based on volunteer availability
            </li>
            <li class="leading-relaxed">
              You acknowledge that no method of electronic storage or transmission is 100% secure
              and accept the inherent risks
            </li>
            <li class="leading-relaxed">
              We rely on third-party providers (Supabase, Cloudflare) for infrastructure security,
              and their security practices are subject to their own policies
            </li>
          </ul>
          <p class="leading-relaxed">
            You use the Service at your own risk and are responsible for maintaining the security of
            your account credentials. If you discover any security vulnerability, please report it
            to legal@tarkovtracker.org immediately.
          </p>
        </section>
        <!-- DATA SHARING AND DISCLOSURE -->
        <section>
          <h2 class="mb-4 text-2xl font-bold">5. Data Sharing and Disclosure</h2>
          <h3 class="mt-6 mb-3 text-xl font-semibold">5.1 We Do Not Sell Your Data</h3>
          <p class="mb-4 leading-relaxed">
            We
            <strong>do not</strong>
            sell, rent, or trade your personal information to third parties for marketing purposes
            or monetary compensation. Your data is not a product.
          </p>
          <h3 class="mt-6 mb-3 text-xl font-semibold">5.2 Service Providers</h3>
          <p class="mb-4 leading-relaxed">
            We share data with third-party service providers who help us operate the Service:
          </p>
          <ul class="mb-4 ml-6 list-disc space-y-2">
            <li class="leading-relaxed">
              <strong>Supabase:</strong>
              Database hosting, authentication, and real-time features
            </li>
            <li class="leading-relaxed">
              <strong>Cloudflare:</strong>
              Web hosting, CDN, DDoS protection, API request handling, edge caching (public game
              data retained up to 7 days; shared profile and team data for a few seconds), and
              performance optimization
            </li>
            <li class="leading-relaxed">
              <strong>Google Analytics and Microsoft Clarity:</strong>
              Website analytics tools used to measure usage trends and improve the Service, subject
              to your analytics consent choice
            </li>
            <li class="leading-relaxed">
              <strong>OAuth Providers:</strong>
              Authentication and identity verification services
            </li>
            <li class="leading-relaxed">
              <strong>Stripe:</strong>
              Payment processing for one-time contributions and supporter subscriptions
            </li>
          </ul>
          <p class="mb-4 leading-relaxed">
            These providers have access to your data only to perform services on our behalf and are
            obligated to protect it in accordance with their own privacy policies.
          </p>
          <h3 class="mt-6 mb-3 text-xl font-semibold">5.3 Team Features</h3>
          <p class="mb-4 leading-relaxed">
            When you join or create a team, certain information is shared with team members:
          </p>
          <ul class="mb-4 ml-6 list-disc space-y-2">
            <li class="leading-relaxed">
              Your display name, avatar, and basic profile information
            </li>
            <li class="leading-relaxed">
              Your game progress data (quest completions, hideout status, player level)
            </li>
            <li class="leading-relaxed">Your team activity and participation status</li>
            <li class="leading-relaxed">
              Your in-game map position, only if you turn on position sharing. Each new screenshot
              then sends your account ID, current map, coordinates, heading, and the age of the
              screenshot
            </li>
          </ul>
          <p class="mb-4 leading-relaxed">
            Position sharing is off by default. While it is on, every member of that team can see
            your latest position, including members who do not share their own, and your browser
            keeps reading new screenshot names while the game covers the tab. Your choice covers the
            people in the team when you made it. If someone joins, or leaves and returns, sharing
            pauses until you turn it on again. If you leave or are removed and later rejoin, sharing
            stays off until you turn it on again. Positions pass through our real-time messaging
            provider (Supabase) to your teammates' browsers. We do not save them in our database,
            and TarkovTracker stops showing a position 10 minutes after the screenshot. Turning
            sharing off removes your marker for teammates who are connected; a teammate or a sharer
            who is offline at that moment can leave it visible until those 10 minutes end. Your
            choice applies to the browser you made it in, so turn sharing off in each browser where
            you turned it on. A teammate could still record what they saw.
          </p>
          <p class="mb-4 leading-relaxed">
            You control what you share by managing your team memberships and your position sharing
            setting, and can leave teams at any time.
          </p>
          <h3 class="mt-6 mb-3 text-xl font-semibold">5.4 Legal Requirements</h3>
          <p class="mb-4 leading-relaxed">
            We may disclose your information if required by law or in response to:
          </p>
          <ul class="mb-4 ml-6 list-disc space-y-2">
            <li class="leading-relaxed">
              Valid legal processes (subpoenas, court orders, search warrants)
            </li>
            <li class="leading-relaxed">Government or law enforcement requests</li>
            <li class="leading-relaxed">Legal claims or disputes involving the Service</li>
            <li class="leading-relaxed">
              Situations involving potential harm, fraud, or violations of our Terms of Service
            </li>
            <li class="leading-relaxed">
              Protection of our rights, property, safety, or the rights of users and the public
            </li>
          </ul>
          <h3 class="mt-6 mb-3 text-xl font-semibold">5.5 Business Transfers</h3>
          <p class="leading-relaxed">
            If TarkovTracker is involved in a merger, acquisition, asset sale, or transfer of
            control, your information may be transferred to the new entity. We will notify you via
            email and/or prominent notice on the Service before any such transfer.
          </p>
        </section>
        <!-- DATA RETENTION -->
        <section>
          <h2 class="mb-4 text-2xl font-bold">6. Data Retention and Deletion</h2>
          <h3 class="mt-6 mb-3 text-xl font-semibold">6.1 Retention Period</h3>
          <p class="mb-4 leading-relaxed">
            We retain your personal information for as long as necessary to:
          </p>
          <ul class="mb-4 ml-6 list-disc space-y-2">
            <li class="leading-relaxed">Provide the Service and maintain your account</li>
            <li class="leading-relaxed">
              Comply with legal obligations, resolve disputes, and enforce agreements
            </li>
            <li class="leading-relaxed">
              Maintain security, prevent fraud, and investigate violations
            </li>
            <li class="leading-relaxed">Improve the Service and develop new features</li>
          </ul>
          <h3 class="mt-6 mb-3 text-xl font-semibold">6.2 Account Deletion</h3>
          <p class="mb-4 leading-relaxed">
            You may request deletion of your account and associated data at any time:
          </p>
          <ul class="mb-4 ml-6 list-disc space-y-2">
            <li class="leading-relaxed">
              Through the Service settings/account management interface
            </li>
            <li class="leading-relaxed">By contacting us at support@tarkovtracker.org</li>
          </ul>
          <p class="mb-4 leading-relaxed">Upon deletion request, we will:</p>
          <ul class="mb-4 ml-6 list-disc space-y-2">
            <li class="leading-relaxed">
              Remove your personal information and progress data from active systems within 30 days
            </li>
            <li class="leading-relaxed">
              Remove account-linked security audit records (such as hashed IP addresses and
              User-Agent strings), which are deleted when your account is removed — except
              account-deletion rate-limit records, which are kept for up to 90 days to prevent abuse
              of the deletion process
            </li>
            <li class="leading-relaxed">
              Anonymize or delete your data from team records (team names and shared data may
              persist if owned by the team)
            </li>
            <li class="leading-relaxed">
              Retain certain data in encrypted backups for up to 90 days for disaster recovery
              purposes
            </li>
            <li class="leading-relaxed">
              Retain limited data (anonymized logs, aggregated statistics) for legal compliance and
              security purposes
            </li>
          </ul>
          <h3 class="mt-6 mb-3 text-xl font-semibold">6.3 Inactive Account Purging</h3>
          <AccountRetentionPolicy />
          <p class="mt-4 leading-relaxed">
            {{ t('page.account_retention.notice') }}
          </p>
        </section>
        <!-- YOUR RIGHTS AND CHOICES -->
        <section>
          <h2 class="mb-4 text-2xl font-bold">7. Your Rights and Choices</h2>
          <h3 class="mt-6 mb-3 text-xl font-semibold">7.1 Access and Portability</h3>
          <p class="mb-4 leading-relaxed">You have the right to:</p>
          <ul class="mb-4 ml-6 list-disc space-y-2">
            <li class="leading-relaxed">Access your personal information stored in our systems</li>
            <li class="leading-relaxed">
              Request a copy of your data in a portable format (JSON export)
            </li>
            <li class="leading-relaxed">
              Review and update your profile information through account settings
            </li>
          </ul>
          <h3 class="mt-6 mb-3 text-xl font-semibold">7.2 Correction and Update</h3>
          <p class="mb-4 leading-relaxed">You can correct or update your information by:</p>
          <ul class="mb-4 ml-6 list-disc space-y-2">
            <li class="leading-relaxed">
              Editing your profile directly through the Service interface
            </li>
            <li class="leading-relaxed">
              Updating information with your OAuth provider (Twitch, Discord, Google, GitHub, etc.)
            </li>
            <li class="leading-relaxed">
              Contacting us at support@tarkovtracker.org for assistance
            </li>
          </ul>
          <h3 class="mt-6 mb-3 text-xl font-semibold">7.3 Deletion and Objection</h3>
          <p class="mb-4 leading-relaxed">You have the right to:</p>
          <ul class="mb-4 ml-6 list-disc space-y-2">
            <li class="leading-relaxed">Request deletion of your account and personal data</li>
            <li class="leading-relaxed">Object to certain processing activities</li>
            <li class="leading-relaxed">Withdraw consent for optional data collection</li>
          </ul>
          <h3 class="mt-6 mb-3 text-xl font-semibold">7.4 Cookie Controls</h3>
          <p class="mb-4 leading-relaxed">You can control cookies through:</p>
          <ul class="mb-4 ml-6 list-disc space-y-2">
            <li class="leading-relaxed">
              The Analytics Preferences control in the site footer, which lets you allow or decline
              Google Analytics and Microsoft Clarity on this browser
            </li>
            <li class="leading-relaxed">
              Your browser settings (most browsers allow you to refuse or delete cookies)
            </li>
            <li class="leading-relaxed">Clearing your browser cache and local storage</li>
          </ul>
          <p class="mb-4 leading-relaxed">
            Note: Declining analytics will not disable core tracking features of the Service, but
            blocking essential cookies or local storage may impact authentication, preferences, and
            session management.
          </p>
          <h3 class="mt-6 mb-3 text-xl font-semibold">7.5 Regional Privacy Rights</h3>
          <p class="mb-4 leading-relaxed">
            Depending on your location, you may have additional rights under applicable privacy
            laws:
          </p>
          <ul class="mb-4 ml-6 list-disc space-y-2">
            <li class="leading-relaxed">
              <strong>GDPR (European Union):</strong>
              Right to access, rectification, erasure, restriction of processing, data portability,
              and objection
            </li>
            <li class="leading-relaxed">
              <strong>US State Privacy Laws:</strong>
              Depending on your state of residence, laws such as the CCPA/CPRA (California), VCDPA
              (Virginia), CPA (Colorado), CTDPA (Connecticut), UCPA (Utah), and similar state laws
              may grant rights to know, access, correct, delete, and opt out of the sale or sharing
              of personal information (we do not sell your data), and non-discrimination for
              exercising these rights
            </li>
            <li class="leading-relaxed">
              <strong>Other Jurisdictions:</strong>
              Rights may vary based on local data protection laws
            </li>
          </ul>
          <p class="leading-relaxed">
            To exercise these rights, contact us at legal@tarkovtracker.org with your request. We
            will respond within the timeframes required by applicable law.
          </p>
        </section>
        <!-- CHILDREN'S PRIVACY -->
        <section>
          <h2 class="mb-4 text-2xl font-bold">8. Children's Privacy</h2>
          <p class="mb-4 leading-relaxed">
            Our Service is not intended for children under 13 years of age (or the minimum age in
            your jurisdiction). Where applicable law sets a higher minimum age for consenting to the
            processing of personal data (for example, up to 16 in parts of the European Economic
            Area), that higher age applies. We do not knowingly collect personal information from
            children below the applicable age.
          </p>
          <p class="mb-4 leading-relaxed">
            If you are a parent or guardian and believe your child has provided us with personal
            information without your consent, please contact us at legal@tarkovtracker.org. We will
            take steps to delete such information from our systems promptly.
          </p>
          <p class="leading-relaxed">
            Users between 13 and 18 (or the age of majority in their jurisdiction) should use the
            Service only under parental supervision and with parental consent.
          </p>
        </section>
        <!-- THIRD-PARTY SERVICES -->
        <section>
          <h2 class="mb-4 text-2xl font-bold">9. Third-Party Services and Links</h2>
          <h3 class="mt-6 mb-3 text-xl font-semibold">9.1 Third-Party Privacy Policies</h3>
          <p class="mb-4 leading-relaxed">
            Our Service integrates with third-party services that have their own privacy policies:
          </p>
          <ul class="mb-4 ml-6 list-disc space-y-2">
            <li class="leading-relaxed">
              <strong>Supabase:</strong>
              <a
                href="https://supabase.com/privacy"
                target="_blank"
                rel="noopener noreferrer"
                class="text-link hover:text-link-hover underline"
              >
                supabase.com/privacy
              </a>
            </li>
            <li class="leading-relaxed">
              <strong>Cloudflare:</strong>
              <a
                href="https://www.cloudflare.com/privacypolicy/"
                target="_blank"
                rel="noopener noreferrer"
                class="text-link hover:text-link-hover underline"
              >
                cloudflare.com/privacypolicy
              </a>
            </li>
            <li class="leading-relaxed">
              <strong>Discord:</strong>
              <a
                href="https://discord.com/privacy"
                target="_blank"
                rel="noopener noreferrer"
                class="text-link hover:text-link-hover underline"
              >
                discord.com/privacy
              </a>
            </li>
            <li class="leading-relaxed">
              <strong>Stripe:</strong>
              <a
                href="https://stripe.com/privacy"
                target="_blank"
                rel="noopener noreferrer"
                class="text-link hover:text-link-hover underline"
              >
                stripe.com/privacy
              </a>
            </li>
            <li class="leading-relaxed">
              <strong>Google / Google Analytics:</strong>
              <a
                href="https://policies.google.com/privacy"
                target="_blank"
                rel="noopener noreferrer"
                class="text-link hover:text-link-hover underline"
              >
                policies.google.com/privacy
              </a>
            </li>
            <li class="leading-relaxed">
              <strong>Microsoft / Microsoft Clarity:</strong>
              <a
                href="https://privacy.microsoft.com/en-us/privacystatement"
                target="_blank"
                rel="noopener noreferrer"
                class="text-link hover:text-link-hover underline"
              >
                privacy.microsoft.com/en-us/privacystatement
              </a>
            </li>
          </ul>
          <p class="mb-4 leading-relaxed">
            We are not responsible for the privacy practices of these third-party services. We
            encourage you to review their privacy policies before using them.
          </p>
          <p class="mb-4 leading-relaxed">
            If analytics is enabled, Google and Microsoft may process analytics data according to
            your consent choices and their own policies. You can change your analytics preference at
            any time from the site footer.
          </p>
          <h3 class="mt-6 mb-3 text-xl font-semibold">9.2 External Links</h3>
          <p class="leading-relaxed">
            Our Service may contain links to external websites (GitHub, Discord, game wikis, etc.).
            We are not responsible for the privacy practices or content of these external sites.
            Your interactions with external sites are governed by their respective privacy policies.
          </p>
        </section>
        <!-- OPEN SOURCE CONSIDERATIONS -->
        <section>
          <h2 class="mb-4 text-2xl font-bold">10. Open Source Transparency</h2>
          <h3 class="mt-6 mb-3 text-xl font-semibold">10.1 Code Accessibility</h3>
          <p class="mb-4 leading-relaxed">
            TarkovTracker is an open-source project licensed under GPLv3. Our source code is
            publicly available at
            <a
              href="https://github.com/tarkovtracker-org"
              target="_blank"
              rel="noopener noreferrer"
              class="text-link hover:text-link-hover underline"
            >
              github.com/tarkovtracker-org
            </a>
            .
          </p>
          <p class="mb-4 leading-relaxed">This means:</p>
          <ul class="mb-4 ml-6 list-disc space-y-2">
            <li class="leading-relaxed">
              Anyone can review our code to understand how we handle data
            </li>
            <li class="leading-relaxed">Security researchers can audit our implementation</li>
            <li class="leading-relaxed">
              Contributors may have visibility into certain technical aspects of data handling
            </li>
            <li class="leading-relaxed">
              You can self-host the application if you prefer to control your own data
            </li>
          </ul>
          <h3 class="mt-6 mb-3 text-xl font-semibold">10.2 Contributor Access</h3>
          <p class="mb-4 leading-relaxed">
            <strong>Important Clarification:</strong>
            While the codebase is open-source and maintained by multiple contributors:
          </p>
          <ul class="mb-4 ml-6 list-disc space-y-2">
            <li class="leading-relaxed">
              Only the project owner has administrative access to production databases and
              authentication systems
            </li>
            <li class="leading-relaxed">
              Contributors do not have access to user data, production credentials, or personal
              information
            </li>
            <li class="leading-relaxed">
              All code changes undergo review before deployment to production
            </li>
            <li class="leading-relaxed">
              Database credentials and API keys are not shared in the public repository
            </li>
          </ul>
          <h3 class="mt-6 mb-3 text-xl font-semibold">10.3 Community Feedback</h3>
          <p class="leading-relaxed">
            Discussions about privacy practices, security improvements, and data handling may occur
            in public GitHub issues or community channels. We do not disclose specific user data or
            individual account information in these discussions.
          </p>
        </section>
        <!-- INTERNATIONAL TRANSFERS -->
        <section>
          <h2 class="mb-4 text-2xl font-bold">11. International Data Transfers</h2>
          <p class="mb-4 leading-relaxed">
            TarkovTracker operates globally and may transfer, store, and process your information in
            countries other than your country of residence. These countries may have data protection
            laws different from those in your jurisdiction.
          </p>
          <p class="mb-4 leading-relaxed">
            Our infrastructure providers (Supabase/AWS, Cloudflare) maintain data centers in
            multiple regions worldwide. By using the Service, you consent to the transfer of your
            information to these locations.
          </p>
          <p class="leading-relaxed">
            We take reasonable steps to ensure that your data receives adequate protection wherever
            it is processed, in accordance with this Privacy Policy and applicable law.
          </p>
        </section>
        <!-- CHANGES TO PRIVACY POLICY -->
        <section>
          <h2 class="mb-4 text-2xl font-bold">12. Changes to This Privacy Policy</h2>
          <p class="mb-4 leading-relaxed">
            We may update this Privacy Policy from time to time to reflect changes in our practices,
            legal requirements, or Service features. When we make changes, we will:
          </p>
          <ul class="mb-4 ml-6 list-disc space-y-2">
            <li class="leading-relaxed">Update the "Last Updated" date at the top of this page</li>
            <li class="leading-relaxed">
              Notify you of material changes through the Service interface, email, or GitHub
              announcements
            </li>
            <li class="leading-relaxed">
              Provide a reasonable notice period before significant changes take effect
            </li>
          </ul>
          <p class="mb-4 leading-relaxed">
            Your continued use of the Service after changes take effect constitutes acceptance of
            the updated Privacy Policy. If you do not agree with the changes, you should discontinue
            use and delete your account.
          </p>
          <p class="leading-relaxed">
            We encourage you to review this Privacy Policy periodically to stay informed about our
            data practices.
          </p>
        </section>
        <!-- CONTACT INFORMATION -->
        <section>
          <h2 class="mb-4 text-2xl font-bold">13. Contact Us</h2>
          <p class="mb-4 leading-relaxed">
            If you have questions, concerns, or requests regarding this Privacy Policy or our data
            practices, please contact us:
          </p>
          <ul class="mb-4 ml-6 list-disc space-y-2">
            <li class="leading-relaxed">
              <strong>Privacy & Data Requests:</strong>
              legal@tarkovtracker.org
            </li>
            <li class="leading-relaxed">
              <strong>General Support:</strong>
              support@tarkovtracker.org
            </li>
            <li class="leading-relaxed">
              <strong>GitHub Organization:</strong>
              <a
                href="https://github.com/tarkovtracker-org"
                target="_blank"
                rel="noopener noreferrer"
                class="text-link hover:text-link-hover underline"
              >
                github.com/tarkovtracker-org
              </a>
            </li>
            <li class="leading-relaxed">
              <strong>Security Vulnerabilities:</strong>
              legal@tarkovtracker.org (please include "SECURITY" in subject line)
            </li>
          </ul>
          <p class="mb-4 leading-relaxed">
            For data subject access requests, deletion requests, or other privacy rights exercises,
            please include:
          </p>
          <ul class="mb-4 ml-6 list-disc space-y-2">
            <li class="leading-relaxed">Your registered email address or username</li>
            <li class="leading-relaxed">A clear description of your request</li>
            <li class="leading-relaxed">
              Verification information (we may need to confirm your identity)
            </li>
          </ul>
          <p class="leading-relaxed">
            We will respond to privacy-related requests within 30 days (or as required by applicable
            law). As a volunteer-run project, response times may vary during periods of high volume
            or limited volunteer availability.
          </p>
        </section>
        <!-- DISCLAIMER -->
        <section>
          <h2 class="mb-4 text-2xl font-bold">14. Disclaimer and Limitations</h2>
          <p class="mb-4 leading-relaxed">
            <strong>IMPORTANT - PLEASE READ CAREFULLY:</strong>
          </p>
          <p class="mb-4 leading-relaxed">
            As a free, open-source, volunteer-operated project, we must be transparent about our
            limitations:
          </p>
          <ul class="mb-4 ml-6 list-disc space-y-2">
            <li class="leading-relaxed">
              <strong>No Guarantee of Security:</strong>
              We cannot guarantee that your personal information will be 100% secure or that
              unauthorized access will never occur
            </li>
            <li class="leading-relaxed">
              <strong>No Warranty:</strong>
              The Service and all data handling practices are provided "AS IS" without warranties of
              any kind, express or implied
            </li>
            <li class="leading-relaxed">
              <strong>Limited Resources:</strong>
              Response times for privacy requests may be longer than commercial services due to
              volunteer availability
            </li>
            <li class="leading-relaxed">
              <strong>Third-Party Reliance:</strong>
              We rely on third-party infrastructure providers (Supabase, Cloudflare) and cannot
              control their security practices beyond choosing reputable providers
            </li>
            <li class="leading-relaxed">
              <strong>Potential Data Loss:</strong>
              While we implement backups, data loss due to technical failures, security incidents,
              or service discontinuation is possible
            </li>
            <li class="leading-relaxed">
              <strong>{{ t('page.account_retention.liability_label') }}</strong>
              {{ t('page.account_retention.liability') }}
            </li>
          </ul>
          <p class="mb-4 leading-relaxed">
            <strong>
              By using the Service, you acknowledge and accept these limitations and use the Service
              at your own risk.
            </strong>
          </p>
          <p class="leading-relaxed">
            We take privacy seriously and implement reasonable protections, but we cannot provide
            the same level of guarantees as large commercial platforms with dedicated security
            teams.
          </p>
        </section>
        <!-- ACKNOWLEDGMENT -->
        <section>
          <h2 class="mb-4 text-2xl font-bold">15. Your Acknowledgment and Consent</h2>
          <p class="mb-4 leading-relaxed">
            By using TarkovTracker, you acknowledge that you have read and understood this Privacy
            Policy and agree to the collection, use, storage, and disclosure of your personal
            information as described herein.
          </p>
          <p class="mb-4 leading-relaxed">You understand and accept:</p>
          <ul class="mb-4 ml-6 list-disc space-y-2">
            <li class="leading-relaxed">
              The inherent risks of using a volunteer-operated, open-source service
            </li>
            <li class="leading-relaxed">That we cannot guarantee absolute privacy or security</li>
            <li class="leading-relaxed">
              That you are solely responsible for the security of your account credentials
            </li>
            <li class="leading-relaxed">
              That third-party services have their own privacy policies and practices
            </li>
            <li class="leading-relaxed">
              That your data may be transferred and processed in multiple countries
            </li>
          </ul>
          <p class="leading-relaxed font-bold">
            If you do not agree with this Privacy Policy, please do not use the Service.
          </p>
        </section>
      </div>
    </div>
  </UContainer>
</template>
<script setup lang="ts">
  import AccountRetentionPolicy from '@/components/AccountRetentionPolicy.vue';
  import PageHeader from '@/components/ui/PageHeader.vue';
  const { t } = useI18n({ useScope: 'global' });
</script>
