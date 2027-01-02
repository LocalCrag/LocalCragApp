# [2.0.0-rc.1](https://github.com/LocalCrag/LocalCragApp/compare/v1.80.0...v2.0.0-rc.1) (2027-01-02)

### Bug Fixes

* **account:** allow saving the account form after the email was typed back ([#1751](https://github.com/LocalCrag/LocalCragApp/issues/1751)) ([a75e58c](https://github.com/LocalCrag/LocalCragApp/commit/a75e58ce98cfcdb008ceb8e59f89b104590415c1))
* **account:** answer 401 for malformed passkey attestations ([#1716](https://github.com/LocalCrag/LocalCragApp/issues/1716)) ([da967b6](https://github.com/LocalCrag/LocalCragApp/commit/da967b6a14f624d326f5047631e736cac02baa7e))
* **account:** answer 404 for unknown avatar and app alert ids ([#1728](https://github.com/LocalCrag/LocalCragApp/issues/1728)) ([70a4145](https://github.com/LocalCrag/LocalCragApp/commit/70a41451fc704c79aa012b4523264cdec9648276))
* **account:** apply the account language for restored sessions and after a password reset ([#1696](https://github.com/LocalCrag/LocalCragApp/issues/1696)) ([f215f09](https://github.com/LocalCrag/LocalCragApp/commit/f215f0970b58dacf6762b8896590d8f9f3d8a2e6))
* **account:** confirm an email change from the mail link when logged out ([#1758](https://github.com/LocalCrag/LocalCragApp/issues/1758)) ([d11873e](https://github.com/LocalCrag/LocalCragApp/commit/d11873e93109589cf57bfbb076e17ac0d7beb0b4))
* **account:** count failed logins per account and address ([#1594](https://github.com/LocalCrag/LocalCragApp/issues/1594)) ([dde9efb](https://github.com/LocalCrag/LocalCragApp/commit/dde9efb4a0fe8df1c9094e4f41d5db4a478d7b26))
* **account:** count sign-up and activation mail limits per client address ([#1676](https://github.com/LocalCrag/LocalCragApp/issues/1676)) ([896316a](https://github.com/LocalCrag/LocalCragApp/commit/896316a475220ef78349f774328bacf984c2a078)), closes [#1599](https://github.com/LocalCrag/LocalCragApp/issues/1599), references [#1594](https://github.com/LocalCrag/LocalCragApp/issues/1594)
* **account:** count two-factor codes and code mails per client address ([#1643](https://github.com/LocalCrag/LocalCragApp/issues/1643)) ([5fc2db5](https://github.com/LocalCrag/LocalCragApp/commit/5fc2db578d15d9d92eef6b0d1f3a629567f5da34))
* **account:** discard email 2FA setup code after five wrong codes ([#1583](https://github.com/LocalCrag/LocalCragApp/issues/1583)) ([d6a09ec](https://github.com/LocalCrag/LocalCragApp/commit/d6a09ec566d74f988707ecd19996c2fa7ede6f1c))
* **account:** drop passkeys set up before activation when an invite is resent ([#1606](https://github.com/LocalCrag/LocalCragApp/issues/1606)) ([6d62f10](https://github.com/LocalCrag/LocalCragApp/commit/6d62f105045ef217ef3ba0f69e03e1eccb54560c))
* **account:** end other sessions when a login factor is added ([#1620](https://github.com/LocalCrag/LocalCragApp/issues/1620)) ([dc3c696](https://github.com/LocalCrag/LocalCragApp/commit/dc3c69685f8b591dbcc328a804c07c7879a0f80b))
* **account:** group IPv6 clients by /64 and keep known devices out of the login lockout ([#1610](https://github.com/LocalCrag/LocalCragApp/issues/1610)) ([8aca52f](https://github.com/LocalCrag/LocalCragApp/commit/8aca52f9a0a64f19fdab1c4ce418320ee5c223ae)), references [#1594](https://github.com/LocalCrag/LocalCragApp/issues/1594)
* **account:** handle an unreadable authenticator secret without a 500 ([#1715](https://github.com/LocalCrag/LocalCragApp/issues/1715)) ([8a84d03](https://github.com/LocalCrag/LocalCragApp/commit/8a84d030841b1b787afa273143a10624c7f2714d))
* **account:** hide own-user content when cleared and stop permission directive subscription leaks ([#1687](https://github.com/LocalCrag/LocalCragApp/issues/1687)) ([23e9a2a](https://github.com/LocalCrag/LocalCragApp/commit/23e9a2a3e2e0e1c6b07b7fce6cff2ba16ab0f124)), references [#1688](https://github.com/LocalCrag/LocalCragApp/issues/1688) [#1689](https://github.com/LocalCrag/LocalCragApp/issues/1689) [#1691](https://github.com/LocalCrag/LocalCragApp/issues/1691) [#1692](https://github.com/LocalCrag/LocalCragApp/issues/1692) [#1693](https://github.com/LocalCrag/LocalCragApp/issues/1693) [#1684](https://github.com/LocalCrag/LocalCragApp/issues/1684)
* **account:** keep a valid reset or activation link when the mail is requested again ([#1647](https://github.com/LocalCrag/LocalCragApp/issues/1647)) ([636be13](https://github.com/LocalCrag/LocalCragApp/commit/636be13d225b321e4c868d6573982ec8da07eea2))
* **account:** keep one-time tokens out of Matomo and Sentry ([#1641](https://github.com/LocalCrag/LocalCragApp/issues/1641)) ([73242cf](https://github.com/LocalCrag/LocalCragApp/commit/73242cf92a8e1b40c2b83ea53acec326db6dfda6))
* **account:** keep the email-change token out of the link path ([#1653](https://github.com/LocalCrag/LocalCragApp/issues/1653)) ([02a1152](https://github.com/LocalCrag/LocalCragApp/commit/02a11526c5928df0b1531e95c368476150597f45))
* **account:** limit guesses at the current authenticator code ([#1636](https://github.com/LocalCrag/LocalCragApp/issues/1636)) ([e7269a1](https://github.com/LocalCrag/LocalCragApp/commit/e7269a1de05eae2303be97c03e424ac1d8a724a7))
* **account:** log the user out in the client when the session has ended ([#1698](https://github.com/LocalCrag/LocalCragApp/issues/1698)) ([f52e033](https://github.com/LocalCrag/LocalCragApp/commit/f52e0332c7bd919763fc0f666cbdeb024c418471))
* **account:** rate limit password hashing on activation, reset and step-up ([#1632](https://github.com/LocalCrag/LocalCragApp/issues/1632)) ([9aa9544](https://github.com/LocalCrag/LocalCragApp/commit/9aa95440ee6d6c3c76cf3c112c2ab7a520a35d0b))
* **account:** rate-limit step-up password and passkey checks ([#1588](https://github.com/LocalCrag/LocalCragApp/issues/1588)) ([a4cd409](https://github.com/LocalCrag/LocalCragApp/commit/a4cd4091a349a56ccb3354ba8066f0d0ccdf067d))
* **account:** require a second-factor code for sensitive account changes ([#1659](https://github.com/LocalCrag/LocalCragApp/issues/1659)) ([08803d1](https://github.com/LocalCrag/LocalCragApp/commit/08803d1281e7a4b4862fe2e8bdb25d111518ec5c)), references [#1657](https://github.com/LocalCrag/LocalCragApp/issues/1657)
* **account:** require password or passkey to remove a credential ([#1589](https://github.com/LocalCrag/LocalCragApp/issues/1589)) ([3cb47cd](https://github.com/LocalCrag/LocalCragApp/commit/3cb47cd6abd7f6934ab059212d4dae82187b064a))
* **account:** require user verification for passkeys ([#1578](https://github.com/LocalCrag/LocalCragApp/issues/1578)) ([6953798](https://github.com/LocalCrag/LocalCragApp/commit/6953798a9bea56656adc788aee8f59c980ea8047))
* **account:** save no account edits when the email change proof fails ([#1727](https://github.com/LocalCrag/LocalCragApp/issues/1727)) ([b9f17dc](https://github.com/LocalCrag/LocalCragApp/commit/b9f17dc62814746c3263116a0d4a887c9198ecab))
* **account:** send the activation token in the request body instead of the URL path ([#1590](https://github.com/LocalCrag/LocalCragApp/issues/1590)) ([106644d](https://github.com/LocalCrag/LocalCragApp/commit/106644dc251f4d781309fcd48ff319c56d46036b))
* **account:** stop pending email changes from blocking an address ([#1587](https://github.com/LocalCrag/LocalCragApp/issues/1587)) ([7b7d14b](https://github.com/LocalCrag/LocalCragApp/commit/7b7d14b09986c84c0de2b8f95b39ff8b2cd90a7d))
* **account:** tighten two-factor checks and CSRF token handling ([#1612](https://github.com/LocalCrag/LocalCragApp/issues/1612)) ([04b08cf](https://github.com/LocalCrag/LocalCragApp/commit/04b08cf2917440d06626b18323866a0ec0dfb27a))
* **account:** trim the email in forgot-password and resend-activation ([#1791](https://github.com/LocalCrag/LocalCragApp/issues/1791)) ([0b5a178](https://github.com/LocalCrag/LocalCragApp/commit/0b5a178c6bc63cc2afc70031b3c869158196a0e0))
* **account:** use separate tokens to confirm and cancel an email change ([#1544](https://github.com/LocalCrag/LocalCragApp/issues/1544)) ([2e73954](https://github.com/LocalCrag/LocalCragApp/commit/2e739544153ce9540f21b1d7a60f4b81c929d844))
* **ascents:** allow editing year-only ascents of the current year in january ([#1707](https://github.com/LocalCrag/LocalCragApp/issues/1707)) ([948b9bb](https://github.com/LocalCrag/LocalCragApp/commit/948b9bb0fe9ed2b604a8aaff1ae291e49c36c89e))
* **ascents:** apply the completion line filters to the counted ascents ([#1719](https://github.com/LocalCrag/LocalCragApp/issues/1719)) ([3430b79](https://github.com/LocalCrag/LocalCragApp/commit/3430b790c33e1454d53dcd4295e188934530533f))
* **ascents:** reject ascents that have neither a year nor a date ([#1710](https://github.com/LocalCrag/LocalCragApp/issues/1710)) ([4935054](https://github.com/LocalCrag/LocalCragApp/commit/4935054e4b7f18c6a27b09204e1568f95fd479d4))
* **ascents:** stop the grade update thread from hanging the backend tests ([#1614](https://github.com/LocalCrag/LocalCragApp/issues/1614)) ([a18aec2](https://github.com/LocalCrag/LocalCragApp/commit/a18aec27bd370ee7f06d50ad576959cb954f9f13))
* **comments:** cap the users one comment can mention ([#1619](https://github.com/LocalCrag/LocalCragApp/issues/1619)) ([274326a](https://github.com/LocalCrag/LocalCragApp/commit/274326a1f9122ce01697da70a18217c855434594))
* **comments:** hide comments on lines the viewer may not see ([#1604](https://github.com/LocalCrag/LocalCragApp/issues/1604)) ([2e722bb](https://github.com/LocalCrag/LocalCragApp/commit/2e722bbbb0b507fa54feeabe78fc7a0ddb83a2e3))
* **comments:** limit mention notifications per author and allow turning the mail off ([#1657](https://github.com/LocalCrag/LocalCragApp/issues/1657)) ([410c151](https://github.com/LocalCrag/LocalCragApp/commit/410c1514f9d2c08ab4f77d47fca676122d3a2fa9))
* **comments:** rate-limit comment edits and notify each mention once ([#1581](https://github.com/LocalCrag/LocalCragApp/issues/1581)) ([6b289e8](https://github.com/LocalCrag/LocalCragApp/commit/6b289e84c7178ef4b705da7758887a0e9b400264))
* **comments:** translate the reply count into dutch ([#1778](https://github.com/LocalCrag/LocalCragApp/issues/1778)) ([ef6b5e2](https://github.com/LocalCrag/LocalCragApp/commit/ef6b5e2d5e9f31092db79086ce743dee9237cc66))
* **condicaster:** keep the API key out of Sentry events ([#1638](https://github.com/LocalCrag/LocalCragApp/issues/1638)) ([a5f8ef4](https://github.com/LocalCrag/LocalCragApp/commit/a5f8ef439c96cf39557a0c53a57fdea57ca9045f))
* **condicaster:** report search timeouts and non-JSON bodies as unavailable ([#1686](https://github.com/LocalCrag/LocalCragApp/issues/1686)) ([7da9e90](https://github.com/LocalCrag/LocalCragApp/commit/7da9e90dd708b58efe566e9119aad70beec0aa2c))
* **condicaster:** retry the refresh of a newly linked crag instead of dropping it ([#1732](https://github.com/LocalCrag/LocalCragApp/issues/1732)) ([7365ae4](https://github.com/LocalCrag/LocalCragApp/commit/7365ae4138d50842a42a6d89b4537609d4e3cd75))
* **condicaster:** show no unknown error toast next to the condicaster api key error ([#1780](https://github.com/LocalCrag/LocalCragApp/issues/1780)) ([d8bc1ea](https://github.com/LocalCrag/LocalCragApp/commit/d8bc1ea912c636b6ef1577ebe96c86015ec95f1d))
* **condicaster:** stop the crag search spinner after retyping the same query ([#1790](https://github.com/LocalCrag/LocalCragApp/issues/1790)) ([a8ffa2e](https://github.com/LocalCrag/LocalCragApp/commit/a8ffa2e8196774d6f7d78bb8930f2c0635f0066d))
* **condicaster:** use the new API domain ([#1681](https://github.com/LocalCrag/LocalCragApp/issues/1681)) ([071a112](https://github.com/LocalCrag/LocalCragApp/commit/071a112846aff5356fa8ce8bd856622b55f87271))
* **core:** accept only 1-5 star ratings on ascents ([#1524](https://github.com/LocalCrag/LocalCragApp/issues/1524)) ([7e58795](https://github.com/LocalCrag/LocalCragApp/commit/7e587958b478f1f3b6fd4ed99d07cbeeca9164d5))
* **core:** accept the server's SMTP types in the Helm chart ([#1672](https://github.com/LocalCrag/LocalCragApp/issues/1672)) ([f9458f7](https://github.com/LocalCrag/LocalCragApp/commit/f9458f7a6c46812b1dbaff8728d28f0bcda28326)), closes [#1568](https://github.com/LocalCrag/LocalCragApp/issues/1568)
* **core:** add a shared load-error state with retry and use it in the user statistics ([#1825](https://github.com/LocalCrag/LocalCragApp/issues/1825)) ([b24feb5](https://github.com/LocalCrag/LocalCragApp/commit/b24feb578c659a607419ff3d6726cc06b07f79c9))
* **core:** add client .dockerignore ([#1622](https://github.com/LocalCrag/LocalCragApp/issues/1622)) ([626b01a](https://github.com/LocalCrag/LocalCragApp/commit/626b01a17ff46d669a2f2b02fcceb96d90362985)), closes [#1564](https://github.com/LocalCrag/LocalCragApp/issues/1564)
* **core:** allow only downloads on the public storage endpoint ([#1611](https://github.com/LocalCrag/LocalCragApp/issues/1611)) ([984bd79](https://github.com/LocalCrag/LocalCragApp/commit/984bd793c75963b3062c3a9c3d625d8f74af4c8b))
* **core:** allow only letters and separators in user names ([#1520](https://github.com/LocalCrag/LocalCragApp/issues/1520)) ([c61efa2](https://github.com/LocalCrag/LocalCragApp/commit/c61efa27dfb423f39896d238297f923a35ce5137))
* **core:** answer 400 instead of 500 for strings with a nul byte ([#1724](https://github.com/LocalCrag/LocalCragApp/issues/1724)) ([d535f60](https://github.com/LocalCrag/LocalCragApp/commit/d535f6090bd80cd07ef520b00622474bac5ee33f))
* **core:** answer 404 for secret spots without access ([#1506](https://github.com/LocalCrag/LocalCragApp/issues/1506)) ([43e4cb0](https://github.com/LocalCrag/LocalCragApp/commit/43e4cb0b858f8d3a168d00174a53903875c169ed)), references [#1495](https://github.com/LocalCrag/LocalCragApp/issues/1495)
* **core:** answer malformed ids with 400 or 404 instead of 500 ([#1650](https://github.com/LocalCrag/LocalCragApp/issues/1650)) ([22c7b2a](https://github.com/LocalCrag/LocalCragApp/commit/22c7b2aa18d287ae6d30879cced183d19b1f6385))
* **core:** answer passkey signup options alike for existing addresses ([#1514](https://github.com/LocalCrag/LocalCragApp/issues/1514)) ([6941642](https://github.com/LocalCrag/LocalCragApp/commit/69416425da65c91eb95d271c16bbb213aba327ee))
* **core:** apply a filter or sort change made while a list page is loading ([#1777](https://github.com/LocalCrag/LocalCragApp/issues/1777)) ([41c5c3e](https://github.com/LocalCrag/LocalCragApp/commit/41c5c3ec0cad094a146bd749fd1f69a23b8afba4))
* **core:** block saving a form while an image upload is running ([#1809](https://github.com/LocalCrag/LocalCragApp/issues/1809)) ([aac59f0](https://github.com/LocalCrag/LocalCragApp/commit/aac59f015e778afa69eadde297b1efb56d2c1d2b))
* **core:** bound user input sizes and check gallery file ownership ([#1649](https://github.com/LocalCrag/LocalCragApp/issues/1649)) ([0f3a23b](https://github.com/LocalCrag/LocalCragApp/commit/0f3a23b68fdccf628c50fc08ccde28de5519b37c))
* **core:** build the server image without compilers or test tools and run it as a non-root user ([#1528](https://github.com/LocalCrag/LocalCragApp/issues/1528)) ([2194d31](https://github.com/LocalCrag/LocalCragApp/commit/2194d31e0014ce73490d0b4f5b8628887fe7eb0b))
* **core:** cap page sizes and reject malformed paging ([#1510](https://github.com/LocalCrag/LocalCragApp/issues/1510)) ([1205dd3](https://github.com/LocalCrag/LocalCragApp/commit/1205dd3fa2512ad706cfdda02afedc1aa6d974fa))
* **core:** cap request bodies at 10 MiB except for uploads ([#1509](https://github.com/LocalCrag/LocalCragApp/issues/1509)) ([045176f](https://github.com/LocalCrag/LocalCragApp/commit/045176f44d8a90f19819b15d5f7c9421607ac87b))
* **core:** cap upload requests at the image limit while video uploads are off ([#1639](https://github.com/LocalCrag/LocalCragApp/issues/1639)) ([6ce5202](https://github.com/LocalCrag/LocalCragApp/commit/6ce5202f5fbc0215f88b2fe4747670783c229c3a))
* **core:** chain the two newest migrations so there is one head ([#1816](https://github.com/LocalCrag/LocalCragApp/issues/1816)) ([f074ce8](https://github.com/LocalCrag/LocalCragApp/commit/f074ce86c4e3e7a14905125a782df759a46a8a67)), references [#1814](https://github.com/LocalCrag/LocalCragApp/issues/1814) [#1812](https://github.com/LocalCrag/LocalCragApp/issues/1812)
* **core:** check secret and draft access for ascent, todo and tag targets ([#1507](https://github.com/LocalCrag/LocalCragApp/issues/1507)) ([d4df161](https://github.com/LocalCrag/LocalCragApp/commit/d4df1616888fed8776f9e2c3767582c82b8a930c))
* **core:** check the session before proxies buffer uploads ([#1546](https://github.com/LocalCrag/LocalCragApp/issues/1546)) ([714d4ea](https://github.com/LocalCrag/LocalCragApp/commit/714d4ea7e3b707dab826251128fddf8268510516))
* **core:** close iframe and video tags in sanitized editor html ([#1711](https://github.com/LocalCrag/LocalCragApp/issues/1711)) ([b0f9c13](https://github.com/LocalCrag/LocalCragApp/commit/b0f9c139ab0f1a0399fabb01a612a1a1af4cb1e4))
* **core:** close the editor's video upload dialog after the upload ([#1810](https://github.com/LocalCrag/LocalCragApp/issues/1810)) ([9509186](https://github.com/LocalCrag/LocalCragApp/commit/9509186191d67180ac0974b257330c45ee38039f))
* **core:** connect the server to Postgres with its own non-superuser role ([#1535](https://github.com/LocalCrag/LocalCragApp/issues/1535)) ([bdccb52](https://github.com/LocalCrag/LocalCragApp/commit/bdccb527e0486ca0d27b7a2d8f70719bbeb5f32b)), references [#1532](https://github.com/LocalCrag/LocalCragApp/issues/1532)
* **core:** count two-factor codes per user across challenges ([#1503](https://github.com/LocalCrag/LocalCragApp/issues/1503)) ([9cd6bd7](https://github.com/LocalCrag/LocalCragApp/commit/9cd6bd7a5e80727a147f877ab0e13e92c6c341cf)), references [#1502](https://github.com/LocalCrag/LocalCragApp/issues/1502)
* **core:** delete accounts that stay unactivated for a week ([#1518](https://github.com/LocalCrag/LocalCragApp/issues/1518)) ([1ae33d2](https://github.com/LocalCrag/LocalCragApp/commit/1ae33d2a69b5df21c510b7efca1097f43de06473))
* **core:** delete orphaned storage objects in a daily job ([#1658](https://github.com/LocalCrag/LocalCragApp/issues/1658)) ([bb1fe00](https://github.com/LocalCrag/LocalCragApp/commit/bb1fe00ae9aee1e57125a57e8ca28bf056f9aee8))
* **core:** do not mark rich-text editors as changed on focus or click ([#1756](https://github.com/LocalCrag/LocalCragApp/issues/1756)) ([867258a](https://github.com/LocalCrag/LocalCragApp/commit/867258a192cf82f8f8721dfb53539ed4a86b428b))
* **core:** don't attach files named in plain-text fields ([#1618](https://github.com/LocalCrag/LocalCragApp/issues/1618)) ([c4cbe42](https://github.com/LocalCrag/LocalCragApp/commit/c4cbe42f0b31f2e13cdb0e1a7622f54bdcbb0224))
* **core:** drop unknown stored starting positions and never show "0 years ago" ([#1689](https://github.com/LocalCrag/LocalCragApp/issues/1689)) ([e93c7ae](https://github.com/LocalCrag/LocalCragApp/commit/e93c7ae9b2e6dd11cb776f9cac1e1a567eb4f357)), closes [#1691](https://github.com/LocalCrag/LocalCragApp/issues/1691), references [#1691](https://github.com/LocalCrag/LocalCragApp/issues/1691) [#1692](https://github.com/LocalCrag/LocalCragApp/issues/1692) [#1687](https://github.com/LocalCrag/LocalCragApp/issues/1687)
* **core:** encrypt and authenticate Helm backups ([#1545](https://github.com/LocalCrag/LocalCragApp/issues/1545)) ([3839642](https://github.com/LocalCrag/LocalCragApp/commit/3839642a3584d44f3a3dd57b6ca899ffc8f85214))
* **core:** encrypt authenticator secrets with TOTP_ENCRYPTION_KEY ([#1517](https://github.com/LocalCrag/LocalCragApp/issues/1517)) ([72277be](https://github.com/LocalCrag/LocalCragApp/commit/72277bebd5bd084b7300a8b8cf11c4f73759e4aa)), references [#1516](https://github.com/LocalCrag/LocalCragApp/issues/1516)
* **core:** enforce map marker rules per spot type ([#1494](https://github.com/LocalCrag/LocalCragApp/issues/1494)) ([eda718e](https://github.com/LocalCrag/LocalCragApp/commit/eda718e864c99be2d7fc3514d2ce0b4bc1540cea)), closes [#1487](https://github.com/LocalCrag/LocalCragApp/issues/1487)
* **core:** follow an os theme switch in charts and the theme toggle ([#1767](https://github.com/LocalCrag/LocalCragApp/issues/1767)) ([46f46e1](https://github.com/LocalCrag/LocalCragApp/commit/46f46e1c58ebcdecb74d5f02673486e0d8f6465c))
* **core:** give names without latin characters a fallback slug ([#1704](https://github.com/LocalCrag/LocalCragApp/issues/1704)) ([b6a53aa](https://github.com/LocalCrag/LocalCragApp/commit/b6a53aa1575d2f5f751a11801346f89ed2ab459a))
* **core:** harden the Helm chart and Docker Compose setup ([#1600](https://github.com/LocalCrag/LocalCragApp/issues/1600)) ([643776f](https://github.com/LocalCrag/LocalCragApp/commit/643776f1b11d09fa29890ba50db94dca66162f4f))
* **core:** hide secret and draft topo items on smaller public endpoints ([#1522](https://github.com/LocalCrag/LocalCragApp/issues/1522)) ([3f3326e](https://github.com/LocalCrag/LocalCragApp/commit/3f3326ee447c97562998671d37240ec20545dc24))
* **core:** hide secret lines and areas in topo image endpoints ([#1495](https://github.com/LocalCrag/LocalCragApp/issues/1495)) ([4d73af7](https://github.com/LocalCrag/LocalCragApp/commit/4d73af7f7725e8fe82e8604b2476748ff2bccefd))
* **core:** keep line breaks out of instance texts used in mail headers ([#1521](https://github.com/LocalCrag/LocalCragApp/issues/1521)) ([88f74ae](https://github.com/LocalCrag/LocalCragApp/commit/88f74aed10c0770e93675b058f3605c761c98ef0)), references [#1501](https://github.com/LocalCrag/LocalCragApp/issues/1501)
* **core:** keep list paging in step after an item is added or removed locally ([#1773](https://github.com/LocalCrag/LocalCragApp/issues/1773)) ([e28c8a9](https://github.com/LocalCrag/LocalCragApp/commit/e28c8a9239b7fbed055cebea0ea3150009cbbe80))
* **core:** keep local dev uploads out of the server image ([#1602](https://github.com/LocalCrag/LocalCragApp/issues/1602)) ([3dd3ad1](https://github.com/LocalCrag/LocalCragApp/commit/3dd3ad1ee76ce6b454d1910b41dc69aaa8fe8ac0))
* **core:** keep passwords and tokens out of Sentry events ([#1512](https://github.com/LocalCrag/LocalCragApp/issues/1512)) ([4381b41](https://github.com/LocalCrag/LocalCragApp/commit/4381b411be97cbac09109423bcfae8282a7dd329))
* **core:** keep spaces next to mentions and media when editing saved text ([#1749](https://github.com/LocalCrag/LocalCragApp/issues/1749)) ([e940df0](https://github.com/LocalCrag/LocalCragApp/commit/e940df0e1372ea5be268874aca8291315ccedaed))
* **core:** keep storage and client ports off public interfaces and scope the app's storage account ([#1527](https://github.com/LocalCrag/LocalCragApp/issues/1527)) ([16600ad](https://github.com/LocalCrag/LocalCragApp/commit/16600adb51e41674f932a008bb10bac091fa801c))
* **core:** keep the color of bold and italic text when editing saved text ([#1760](https://github.com/LocalCrag/LocalCragApp/issues/1760)) ([4f461e2](https://github.com/LocalCrag/LocalCragApp/commit/4f461e2addf276c580094f8b1ce8517d17380578))
* **core:** keep unsaved edits in other settings tabs when saving one tab ([#1744](https://github.com/LocalCrag/LocalCragApp/issues/1744)) ([826aa2c](https://github.com/LocalCrag/LocalCragApp/commit/826aa2c458377b98fb15337f854fe4994a13cf6f))
* **core:** let /api take precedence over the static-asset location in nginx ([#1668](https://github.com/LocalCrag/LocalCragApp/issues/1668)) ([33070e9](https://github.com/LocalCrag/LocalCragApp/commit/33070e98f8304775bbfc9898e60ebb26a2450275)), closes [#1565](https://github.com/LocalCrag/LocalCragApp/issues/1565)
* **core:** let a new signup replace an unactivated account ([#1497](https://github.com/LocalCrag/LocalCragApp/issues/1497)) ([b70bebb](https://github.com/LocalCrag/LocalCragApp/commit/b70bebb39f512a7ac3a351f5b59bc96b501b08e8)), closes [#1487](https://github.com/LocalCrag/LocalCragApp/issues/1487)
* **core:** let only admins trigger the Sentry test error ([#1525](https://github.com/LocalCrag/LocalCragApp/issues/1525)) ([eb8ff46](https://github.com/LocalCrag/LocalCragApp/commit/eb8ff466ab4de4e40733592d7086c1a4f595d2d3)), references [#1480](https://github.com/LocalCrag/LocalCragApp/issues/1480)
* **core:** let only the superadmin change the Matomo tracker URL ([#1621](https://github.com/LocalCrag/LocalCragApp/issues/1621)) ([e249a2f](https://github.com/LocalCrag/LocalCragApp/commit/e249a2f6c7d3326ac97d3ee16ddbe9ec5824428b))
* **core:** let the backup and restore jobs wait for Postgres and storage ([#1539](https://github.com/LocalCrag/LocalCragApp/issues/1539)) ([8ef63a8](https://github.com/LocalCrag/LocalCragApp/commit/8ef63a81c318c89aabd10d4552ea5fb64e4a7261)), references [#1534](https://github.com/LocalCrag/LocalCragApp/issues/1534)
* **core:** let the Postgres upgrade run on volumes that Kubernetes mounts with fsGroup ([#1540](https://github.com/LocalCrag/LocalCragApp/issues/1540)) ([d2bf876](https://github.com/LocalCrag/LocalCragApp/commit/d2bf8761dcc8c6f26dc129f42615efcea219586f))
* **core:** limit login attempts per account and hash for unknown emails ([#1502](https://github.com/LocalCrag/LocalCragApp/issues/1502)) ([d0a1916](https://github.com/LocalCrag/LocalCragApp/commit/d0a1916a67b98fe433623201d1ae82818e9f28c9))
* **core:** limit rock explorer changes and topo quality to moderators ([#1508](https://github.com/LocalCrag/LocalCragApp/issues/1508)) ([524ec31](https://github.com/LocalCrag/LocalCragApp/commit/524ec3121f34c1933378a9aba8187b7c63b9ab4f))
* **core:** limit uploads per account for users who are not moderators ([#1595](https://github.com/LocalCrag/LocalCragApp/issues/1595)) ([05ca94f](https://github.com/LocalCrag/LocalCragApp/commit/05ca94f3da7d6ce1374a32fd75ac6c8319b9f045))
* **core:** link only the inserted address when adding a link at the caret ([#1766](https://github.com/LocalCrag/LocalCragApp/issues/1766)) ([715ba29](https://github.com/LocalCrag/LocalCragApp/commit/715ba29ed0340efa21544fbe6d0fd86a53d29232))
* **core:** load the rules read status from the account after logging in within the app ([#1699](https://github.com/LocalCrag/LocalCragApp/issues/1699)) ([ef8062f](https://github.com/LocalCrag/LocalCragApp/commit/ef8062f3987c265584bf1d175ab763d9e4f625cc))
* **core:** look mentions up again after login or logout ([#1795](https://github.com/LocalCrag/LocalCragApp/issues/1795)) ([6724064](https://github.com/LocalCrag/LocalCragApp/commit/6724064362a0bdfc4a9ec61bd4dc854ca2f00ffd))
* **core:** make instance settings admin-only and require an https Matomo URL ([#1501](https://github.com/LocalCrag/LocalCragApp/issues/1501)) ([fe6ed49](https://github.com/LocalCrag/LocalCragApp/commit/fe6ed4942edbaeec9f17b75c5eba0c60412b09e3))
* **core:** make the Helm MinIO bucket download-only ([#1511](https://github.com/LocalCrag/LocalCragApp/issues/1511)) ([26186bb](https://github.com/LocalCrag/LocalCragApp/commit/26186bba8278ab56030e323e8857eb04baba1613)), closes [#1498](https://github.com/LocalCrag/LocalCragApp/issues/1498)
* **core:** make the MinIO bucket download-only for anonymous callers ([#1498](https://github.com/LocalCrag/LocalCragApp/issues/1498)) ([ea4602e](https://github.com/LocalCrag/LocalCragApp/commit/ea4602eb8a653faa03cd3b20c876ee80143f8d78))
* **core:** only allow http(s) links in menu items ([#1500](https://github.com/LocalCrag/LocalCragApp/issues/1500)) ([a883678](https://github.com/LocalCrag/LocalCragApp/commit/a8836783197a997fe8d084e8603b0a4e8d794b6d))
* **core:** only allow scripts from the configured tracker host ([#1608](https://github.com/LocalCrag/LocalCragApp/issues/1608)) ([856cfe6](https://github.com/LocalCrag/LocalCragApp/commit/856cfe6a5224cdf7b6339f14564404321dfed711))
* **core:** open the move and scheduled closure dialogs again ([#1660](https://github.com/LocalCrag/LocalCragApp/issues/1660)) ([86c94b9](https://github.com/LocalCrag/LocalCragApp/commit/86c94b9d960c2645fa827f45cd5a0f11cfb83032)), references [#1402](https://github.com/LocalCrag/LocalCragApp/issues/1402)
* **core:** pass SESSION_COOKIE_* from .env to the server in docker-compose ([#1665](https://github.com/LocalCrag/LocalCragApp/issues/1665)) ([102ff6f](https://github.com/LocalCrag/LocalCragApp/commit/102ff6f705d0146281b95e14e2bbf7520effdcc1)), closes [#1569](https://github.com/LocalCrag/LocalCragApp/issues/1569)
* **core:** pass the real client address to the API and limit mails per recipient ([#1504](https://github.com/LocalCrag/LocalCragApp/issues/1504)) ([afc8aae](https://github.com/LocalCrag/LocalCragApp/commit/afc8aaed5cf1897bc6bdaa2e73ab72a5c6ccb4b3))
* **core:** pass the server only the Secret keys it reads ([#1532](https://github.com/LocalCrag/LocalCragApp/issues/1532)) ([36e8875](https://github.com/LocalCrag/LocalCragApp/commit/36e8875c6e65850afeda39b3a6d60f9ed3c39700))
* **core:** pin pipenv by hash and skip npm lifecycle scripts in image builds ([#1644](https://github.com/LocalCrag/LocalCragApp/issues/1644)) ([4b2e2de](https://github.com/LocalCrag/LocalCragApp/commit/4b2e2de3863aef2bde5525e43ffa9b02687a3ced)), references [#1622](https://github.com/LocalCrag/LocalCragApp/issues/1622)
* **core:** pin search_path in superuser SQL and load restores as the app role ([#1642](https://github.com/LocalCrag/LocalCragApp/issues/1642)) ([aa7b409](https://github.com/LocalCrag/LocalCragApp/commit/aa7b4094d490dfec8ae97aaa885cc29925291870))
* **core:** pin the Compose images to versions and make Watchtower opt-in ([#1533](https://github.com/LocalCrag/LocalCragApp/issues/1533)) ([19bf27f](https://github.com/LocalCrag/LocalCragApp/commit/19bf27ff5c7654b56e2728292e088f188926e3fc))
* **core:** pin the Postgres upgrade image to the release version ([#1541](https://github.com/LocalCrag/LocalCragApp/issues/1541)) ([0fd7303](https://github.com/LocalCrag/LocalCragApp/commit/0fd73036ec79d87df401448d7f2ca1eaa15dd366))
* **core:** place the header focus preview like the banner places the image ([#1771](https://github.com/LocalCrag/LocalCragApp/issues/1771)) ([452accb](https://github.com/LocalCrag/LocalCragApp/commit/452accb285f2b661707a7571507ebe9608efe8e1))
* **core:** quote the backup user's password and database name in add_backup_user ([#1675](https://github.com/LocalCrag/LocalCragApp/issues/1675)) ([29e4bae](https://github.com/LocalCrag/LocalCragApp/commit/29e4bae2792a607ab9be2710758349a8e9f59fff)), closes [#1563](https://github.com/LocalCrag/LocalCragApp/issues/1563)
* **core:** random password and tokens for seeded demo users ([#1648](https://github.com/LocalCrag/LocalCragApp/issues/1648)) ([2d2580c](https://github.com/LocalCrag/LocalCragApp/commit/2d2580c56780b4d517afd831ba84987abfaff2c6))
* **core:** rate limit passkey login endpoints ([#1574](https://github.com/LocalCrag/LocalCragApp/issues/1574)) ([8003f58](https://github.com/LocalCrag/LocalCragApp/commit/8003f588a79d1de341c73dcc5a9577c5d17511b3))
* **core:** reduce Sentry sampling and keep store devtools and source maps out of production ([#1631](https://github.com/LocalCrag/LocalCragApp/issues/1631)) ([3970063](https://github.com/LocalCrag/LocalCragApp/commit/3970063c8cee6d60df477e63becea6747f941bd1))
* **core:** refuse console mail and short secrets outside local development ([#1634](https://github.com/LocalCrag/LocalCragApp/issues/1634)) ([068c282](https://github.com/LocalCrag/LocalCragApp/commit/068c28262ceebc7bff2bcae995b6e544d2f9c336))
* **core:** register /api/dev routes only in development ([#1674](https://github.com/LocalCrag/LocalCragApp/issues/1674)) ([0c02a3b](https://github.com/LocalCrag/LocalCragApp/commit/0c02a3b9ddda7a1815cedcb5306d41e1ac6daeaa)), closes [#1555](https://github.com/LocalCrag/LocalCragApp/issues/1555)
* **core:** reject app alerts that end before they start ([#1801](https://github.com/LocalCrag/LocalCragApp/issues/1801)) ([36ddc37](https://github.com/LocalCrag/LocalCragApp/commit/36ddc3795d625884d411f06d5cf6b00cc4225310))
* **core:** reject email links in the rich-text editor ([#1770](https://github.com/LocalCrag/LocalCragApp/issues/1770)) ([0c522a1](https://github.com/LocalCrag/LocalCragApp/commit/0c522a147f7139816b5ed4535c7bc30a12967f18))
* **core:** reject placeholder secrets from the chart README example ([#1579](https://github.com/LocalCrag/LocalCragApp/issues/1579)) ([8aef0d9](https://github.com/LocalCrag/LocalCragApp/commit/8aef0d9d529504831669123724367e6321e97829))
* **core:** release leaked subscriptions and recover from failed requests in shared components ([#1820](https://github.com/LocalCrag/LocalCragApp/issues/1820)) ([6e8f9ce](https://github.com/LocalCrag/LocalCragApp/commit/6e8f9cec3439b14a14e934b7d174b407f2048dd6))
* **core:** release leaked subscriptions and recover from failed requests in user features ([#1823](https://github.com/LocalCrag/LocalCragApp/issues/1823)) ([b6c5d89](https://github.com/LocalCrag/LocalCragApp/commit/b6c5d89d39a77e29d4f209be3d99b6c5d46576dd))
* **core:** release leaked title subscriptions and recover from failed requests ([#1821](https://github.com/LocalCrag/LocalCragApp/issues/1821)) ([5024576](https://github.com/LocalCrag/LocalCragApp/commit/5024576799f91bc639fc17583de217e7f24cb2fa))
* **core:** release scheduler job locks on the connection that took them ([#1714](https://github.com/LocalCrag/LocalCragApp/issues/1714)) ([c286a22](https://github.com/LocalCrag/LocalCragApp/commit/c286a225a9ed2ef62d65208d93c3ec38fe0d7dcb))
* **core:** remove stored objects when an upload request fails ([#1617](https://github.com/LocalCrag/LocalCragApp/issues/1617)) ([afa8e6d](https://github.com/LocalCrag/LocalCragApp/commit/afa8e6d470e736ac815764ae529de7dff7f85907))
* **core:** repair french plural strings that broke rendering ([#1743](https://github.com/LocalCrag/LocalCragApp/issues/1743)) ([cf584c6](https://github.com/LocalCrag/LocalCragApp/commit/cf584c64dec1f67a654878c007b16ce46e841cb1))
* **core:** require a session and hide secret lines in the line editor list ([#1496](https://github.com/LocalCrag/LocalCragApp/issues/1496)) ([3e6d601](https://github.com/LocalCrag/LocalCragApp/commit/3e6d6010377c6da7a1b114285040675328fa9857))
* **core:** require the password or a passkey for sensitive account changes ([#1515](https://github.com/LocalCrag/LocalCragApp/issues/1515)) ([524223e](https://github.com/LocalCrag/LocalCragApp/commit/524223e30427ce4218d4adb1d3d8144068001f24))
* **core:** require the whole value to be one email address ([#1519](https://github.com/LocalCrag/LocalCragApp/issues/1519)) ([1ff82ff](https://github.com/LocalCrag/LocalCragApp/commit/1ff82ff34ff40b42aebb23ff0dcadf268f44d87d))
* **core:** restrict rich-text image and video sources ([#1586](https://github.com/LocalCrag/LocalCragApp/issues/1586)) ([8e0c10d](https://github.com/LocalCrag/LocalCragApp/commit/8e0c10dd2412652caad1a46076a93dc0d4562982))
* **core:** return original upload filenames only to the uploader and moderators ([#1584](https://github.com/LocalCrag/LocalCragApp/issues/1584)) ([ab05b55](https://github.com/LocalCrag/LocalCragApp/commit/ab05b55b427456185b0a7c4d1e96e60991e5ec74))
* **core:** run the Helm chart's containers without privileges and the client image as nginx ([#1530](https://github.com/LocalCrag/LocalCragApp/issues/1530)) ([03097a1](https://github.com/LocalCrag/LocalCragApp/commit/03097a11315f231a6b58602e342c7a935f941060)), references [#1528](https://github.com/LocalCrag/LocalCragApp/issues/1528)
* **core:** sanitize rich text on render and re-sanitize stored HTML ([#1493](https://github.com/LocalCrag/LocalCragApp/issues/1493)) ([743f1bc](https://github.com/LocalCrag/LocalCragApp/commit/743f1bce2cb02ff81f3b4a9d22a5381ed4d11755))
* **core:** sanitize stored rich text before loading it into the editor ([#1576](https://github.com/LocalCrag/LocalCragApp/issues/1576)) ([cb925d0](https://github.com/LocalCrag/LocalCragApp/commit/cb925d07e8420ad626d44c9dfa753b2ee9634b91))
* **core:** send admins new comments in the notification digest and limit comments per author ([#1526](https://github.com/LocalCrag/LocalCragApp/issues/1526)) ([bdc3b48](https://github.com/LocalCrag/LocalCragApp/commit/bdc3b48ecf2b182d1be8f73e9a8d98a7e6867ea9))
* **core:** send mails in the background with a timeout and log mail server errors ([#1529](https://github.com/LocalCrag/LocalCragApp/issues/1529)) ([6afb89e](https://github.com/LocalCrag/LocalCragApp/commit/6afb89e37082b574410e24e3ddb0275ddb216675))
* **core:** send security headers from nginx and Traefik ([#1547](https://github.com/LocalCrag/LocalCragApp/issues/1547)) ([a92409a](https://github.com/LocalCrag/LocalCragApp/commit/a92409a55954d6852a6fb260282e80d7eeeb69a6))
* **core:** serve index.html with Cache-Control: no-cache ([#1664](https://github.com/LocalCrag/LocalCragApp/issues/1664)) ([0d540d6](https://github.com/LocalCrag/LocalCragApp/commit/0d540d673bb74623b5a9b6385733abceb32cdd0b)), closes [#1566](https://github.com/LocalCrag/LocalCragApp/issues/1566)
* **core:** set ingressClassName on the Helm chart's Ingresses ([#1667](https://github.com/LocalCrag/LocalCragApp/issues/1667)) ([fb031c1](https://github.com/LocalCrag/LocalCragApp/commit/fb031c159e8be47e3968f3338d5fdffd528bb4f2)), closes [#1570](https://github.com/LocalCrag/LocalCragApp/issues/1570)
* **core:** show a generic text in the forbidden toast ([#1785](https://github.com/LocalCrag/LocalCragApp/issues/1785)) ([194f244](https://github.com/LocalCrag/LocalCragApp/commit/194f244041e89cf127e33c6432a7c99024dd76c5))
* **core:** show a retry state when account, settings or notification data fails to load ([#1826](https://github.com/LocalCrag/LocalCragApp/issues/1826)) ([7983278](https://github.com/LocalCrag/LocalCragApp/commit/7983278703cc703f65ee027c76141ab2b431ab81))
* **core:** show a retry state when admin, news, ascent, todo, comment and user pages fail to load ([#1829](https://github.com/LocalCrag/LocalCragApp/issues/1829)) ([f33d78b](https://github.com/LocalCrag/LocalCragApp/commit/f33d78b8104f935c0cd47957883380205da6966e))
* **core:** stop publishing the filer and API ports in the production compose file ([#1652](https://github.com/LocalCrag/LocalCragApp/issues/1652)) ([4550989](https://github.com/LocalCrag/LocalCragApp/commit/4550989d6ab8dd478850bce723ddb4f9848c5f08))
* **core:** stop regex rewriting of sanitized rich-text HTML ([#1542](https://github.com/LocalCrag/LocalCragApp/issues/1542)) ([9c9ac87](https://github.com/LocalCrag/LocalCragApp/commit/9c9ac87f19567ad5200133695db5f01f9e395ae8))
* **core:** store a suggester's tabu areas only with their draft paths ([#1523](https://github.com/LocalCrag/LocalCragApp/issues/1523)) ([9b28c9e](https://github.com/LocalCrag/LocalCragApp/commit/9b28c9e5045fb6cba6addd12dcf241d9a18b97eb))
* **core:** store multi-picture jpeg uploads as jpeg instead of mpo ([#1706](https://github.com/LocalCrag/LocalCragApp/issues/1706)) ([c2a80f2](https://github.com/LocalCrag/LocalCragApp/commit/c2a80f26a8351ff9f3cdc86adfcc8f6283e7d137))
* **core:** store session ids and link tokens only as SHA-256 ([#1516](https://github.com/LocalCrag/LocalCragApp/issues/1516)) ([60f910f](https://github.com/LocalCrag/LocalCragApp/commit/60f910fa298485768dd9b470f8225b90d91a38e3))
* **core:** strip location and device metadata from uploaded videos ([#1613](https://github.com/LocalCrag/LocalCragApp/issues/1613)) ([b929104](https://github.com/LocalCrag/LocalCragApp/commit/b929104388dbde84999455215c269c6107c8a0b7))
* **core:** turn on Helm NetworkPolicies by default and scope them to the release ([#1543](https://github.com/LocalCrag/LocalCragApp/issues/1543)) ([37a6d5d](https://github.com/LocalCrag/LocalCragApp/commit/37a6d5df8a7fbec570110f3b060b42da168f6461))
* **core:** update vulnerable server dependencies and enable Renovate vulnerability alerts ([#1593](https://github.com/LocalCrag/LocalCragApp/issues/1593)) ([c10915f](https://github.com/LocalCrag/LocalCragApp/commit/c10915fc43e546f240379a6ff45d3c77c7b0f937))
* **core:** upgrade Pillow to 13 and limit decoders to accepted formats ([#1499](https://github.com/LocalCrag/LocalCragApp/issues/1499)) ([f95c9a6](https://github.com/LocalCrag/LocalCragApp/commit/f95c9a6e23d0910773605224903faad20f06c318))
* **core:** verify the SMTP server certificate in smtps mode ([#1513](https://github.com/LocalCrag/LocalCragApp/issues/1513)) ([27df293](https://github.com/LocalCrag/LocalCragApp/commit/27df2938d43420562150bb4e0f176bbf325010cf))
* **deps:** update frontend (non-major) ([#1548](https://github.com/LocalCrag/LocalCragApp/issues/1548)) ([8baa6ec](https://github.com/LocalCrag/LocalCragApp/commit/8baa6ec8438941cb6b9d14e8f7bc44917674025c)), references [#8203](https://github.com/LocalCrag/LocalCragApp/issues/8203)
* **gallery:** allow tagging a new gallery image with a rock explorer feature ([#1701](https://github.com/LocalCrag/LocalCragApp/issues/1701)) ([c6eb53a](https://github.com/LocalCrag/LocalCragApp/commit/c6eb53a28cb381a496ae103a829e17a01b4fe381))
* **gallery:** delete gallery tags when the tagged topo entity is deleted ([#1700](https://github.com/LocalCrag/LocalCragApp/issues/1700)) ([63e3d75](https://github.com/LocalCrag/LocalCragApp/commit/63e3d750747571cac445aef767dd0f54c4d162fa))
* **gallery:** hide tags of lines the viewer may not see ([#1607](https://github.com/LocalCrag/LocalCragApp/issues/1607)) ([fd0f10e](https://github.com/LocalCrag/LocalCragApp/commit/fd0f10e901cff0ec1eca939198a80d5e619d15fe))
* **gallery:** hide tags of rock explorer drafts the viewer may not see ([#1655](https://github.com/LocalCrag/LocalCragApp/issues/1655)) ([cfb17c4](https://github.com/LocalCrag/LocalCragApp/commit/cfb17c454df99426c3a8e2c488f2a7686139108f))
* **gallery:** only show a new image in galleries it is tagged to ([#1759](https://github.com/LocalCrag/LocalCragApp/issues/1759)) ([943f461](https://github.com/LocalCrag/LocalCragApp/commit/943f46104e9b951879011fd8090c103f649c4da8))
* **gallery:** remove gallery tags and images of deleted objects from existing data ([#1814](https://github.com/LocalCrag/LocalCragApp/issues/1814)) ([c2ae81c](https://github.com/LocalCrag/LocalCragApp/commit/c2ae81ccf7f4c9d1bb4761ee999e866a7ff728cb)), references [#1700](https://github.com/LocalCrag/LocalCragApp/issues/1700) [#1703](https://github.com/LocalCrag/LocalCragApp/issues/1703)
* **gym:** keep the line form pristine when the color picker receives its value ([#1794](https://github.com/LocalCrag/LocalCragApp/issues/1794)) ([33a7afd](https://github.com/LocalCrag/LocalCragApp/commit/33a7afd807b47818b5e8014caf93557443bf5d57))
* **gym:** save the picked set date in the batch editor ([#1705](https://github.com/LocalCrag/LocalCragApp/issues/1705)) ([9c0b6fd](https://github.com/LocalCrag/LocalCragApp/commit/9c0b6fdf7403afc2e547e4fd7d4179240b27e2a6))
* **gym:** show the gym wording in gym instances ([#1691](https://github.com/LocalCrag/LocalCragApp/issues/1691)) ([982867e](https://github.com/LocalCrag/LocalCragApp/commit/982867efc06dd5457118fc029630c9918ccfc079)), references [#918](https://github.com/LocalCrag/LocalCragApp/issues/918) [#1689](https://github.com/LocalCrag/LocalCragApp/issues/1689)
* **history:** load history page without one query per item ([#1817](https://github.com/LocalCrag/LocalCragApp/issues/1817)) ([15449a3](https://github.com/LocalCrag/LocalCragApp/commit/15449a34ffdbce57fb66ebc4caab32a3350b80a6))
* **history:** show a project getting its first grade as a neutral change ([#1797](https://github.com/LocalCrag/LocalCragApp/issues/1797)) ([7e286d0](https://github.com/LocalCrag/LocalCragApp/commit/7e286d0a02b1f111aa1ba9cf517f72fe764fa920))
* **history:** show area, sector and crag entries to users without secret access ([#1654](https://github.com/LocalCrag/LocalCragApp/issues/1654)) ([b611528](https://github.com/LocalCrag/LocalCragApp/commit/b6115285cf89e548c18c06b58f72c73703ab57a9)), closes [#1552](https://github.com/LocalCrag/LocalCragApp/issues/1552)
* **i18n:** keep runtime-built translation keys in i18n:extract ([#1678](https://github.com/LocalCrag/LocalCragApp/issues/1678)) ([1126f22](https://github.com/LocalCrag/LocalCragApp/commit/1126f227396f3caad7ad22a23dc8842d409c10f8)), closes [#1596](https://github.com/LocalCrag/LocalCragApp/issues/1596)
* **maps:** don't offer a second crag, sector or area marker ([#1717](https://github.com/LocalCrag/LocalCragApp/issues/1717)) ([244a40d](https://github.com/LocalCrag/LocalCragApp/commit/244a40dfcabf443d7ec26a18e6a6fd471b4d74d4))
* **maps:** keep loaded tilejson attributes with their overlay when overlays move ([#1761](https://github.com/LocalCrag/LocalCragApp/issues/1761)) ([9ec0d44](https://github.com/LocalCrag/LocalCragApp/commit/9ec0d44b8b4f24c91fc765751af56a0c20f41aeb))
* **maps:** keep overlay saveable after switching vector back to raster ([#1740](https://github.com/LocalCrag/LocalCragApp/issues/1740)) ([5054620](https://github.com/LocalCrag/LocalCragApp/commit/50546202c2f8eff53ec1794c33ee949d515d5d0b))
* **maps:** open Google Maps links with noopener ([#1671](https://github.com/LocalCrag/LocalCragApp/issues/1671)) ([6a73f39](https://github.com/LocalCrag/LocalCragApp/commit/6a73f39087e8a0a0f3ec6ddb8a5008ed67721ccc)), closes [#1567](https://github.com/LocalCrag/LocalCragApp/issues/1567)
* **maps:** require coordinates in the map marker dialog ([#1712](https://github.com/LocalCrag/LocalCragApp/issues/1712)) ([3a28d00](https://github.com/LocalCrag/LocalCragApp/commit/3a28d003a83ff8bdbee534e2fa4dfce1d2f6ce51))
* **maps:** send only server-accepted map marker fields ([#1688](https://github.com/LocalCrag/LocalCragApp/issues/1688)) ([3b631e4](https://github.com/LocalCrag/LocalCragApp/commit/3b631e409fba09a1528175793d6b26ce9edd7f18))
* **maps:** skip loaded marker icons when the map was removed ([#1753](https://github.com/LocalCrag/LocalCragApp/issues/1753)) ([dd18883](https://github.com/LocalCrag/LocalCragApp/commit/dd18883f6909fea5f71a883561e06e2bc95691da))
* **maps:** stop tracing map tile requests to other hosts in Sentry ([#1818](https://github.com/LocalCrag/LocalCragApp/issues/1818)) ([dc1ff21](https://github.com/LocalCrag/LocalCragApp/commit/dc1ff210c40b5a94af39f87afd97251fa29c8623))
* **menu:** offer the rock explorer, topo quality and rating controversies menu item types ([#1702](https://github.com/LocalCrag/LocalCragApp/issues/1702)) ([88567ce](https://github.com/LocalCrag/LocalCragApp/commit/88567ce4e54cf728c3ff143475c22c778522d04b)), references [#1456](https://github.com/LocalCrag/LocalCragApp/issues/1456)
* **menu:** show the title of footer link items in the menu item list ([#1786](https://github.com/LocalCrag/LocalCragApp/issues/1786)) ([4a9db78](https://github.com/LocalCrag/LocalCragApp/commit/4a9db78f900ad94b4c772d93b0beb8203a2a57a5))
* **menu:** translate the footer links again when the language changes ([#1784](https://github.com/LocalCrag/LocalCragApp/issues/1784)) ([92b1d15](https://github.com/LocalCrag/LocalCragApp/commit/92b1d15c34a00f5578d0d4efcb68ca97ba060122))
* **notifications:** hide entities the recipient may not see ([#1591](https://github.com/LocalCrag/LocalCragApp/issues/1591)) ([f8c4e3d](https://github.com/LocalCrag/LocalCragApp/commit/f8c4e3d86ff4c78f33609cb787ec4f0d49405095))
* **notifications:** hide rock explorer features and drafts from recipients who may not see them ([#1609](https://github.com/LocalCrag/LocalCragApp/issues/1609)) ([1ccf769](https://github.com/LocalCrag/LocalCragApp/commit/1ccf769ac94c192c36b9ba6ab0d0073a7a764701)), references [#1591](https://github.com/LocalCrag/LocalCragApp/issues/1591)
* **notifications:** keep the digest job running when an actor account was deleted ([#1646](https://github.com/LocalCrag/LocalCragApp/issues/1646)) ([673df69](https://github.com/LocalCrag/LocalCragApp/commit/673df69223dbdbd12baf031aa286b7f8889ce138))
* **notifications:** mark notifications skipped by mail settings as delivered ([#1811](https://github.com/LocalCrag/LocalCragApp/issues/1811)) ([7846fac](https://github.com/LocalCrag/LocalCragApp/commit/7846fac45a18676049d820391ac244402bd17a08))
* **notifications:** name the instance in digest suggestion links ([#1690](https://github.com/LocalCrag/LocalCragApp/issues/1690)) ([984fbbf](https://github.com/LocalCrag/LocalCragApp/commit/984fbbfcfd6b4143d713aab49f35625a6d370f63))
* **notifications:** notify users mentioned in a draft when it is published ([#1726](https://github.com/LocalCrag/LocalCragApp/issues/1726)) ([a4b64ef](https://github.com/LocalCrag/LocalCragApp/commit/a4b64ef5cdf4efedf5104590cecab0c5d2d43965))
* **notifications:** send digest mails at a fixed time instead of 24 hours after worker start ([#1730](https://github.com/LocalCrag/LocalCragApp/issues/1730)) ([ffde965](https://github.com/LocalCrag/LocalCragApp/commit/ffde9657a84665720597820c9d58c1d64b330577))
* **notifications:** show topo image notifications and rejection messages to authors ([#1685](https://github.com/LocalCrag/LocalCragApp/issues/1685)) ([8648968](https://github.com/LocalCrag/LocalCragApp/commit/8648968d2d7266867407b4f5c0a6df2293d59f14))
* **reactions:** check target visibility before reacting ([#1582](https://github.com/LocalCrag/LocalCragApp/issues/1582)) ([7af008f](https://github.com/LocalCrag/LocalCragApp/commit/7af008ff7e4910cbb2ed6f5b2fbb4893cb637f50))
* **reactions:** rate-limit reactions and send one notification per reacting user ([#1605](https://github.com/LocalCrag/LocalCragApp/issues/1605)) ([7428385](https://github.com/LocalCrag/LocalCragApp/commit/7428385e32485116407c7f235ed35b89025e8556))
* **rock explorer:** handle a failed parking icon load in misc overlays ([#1692](https://github.com/LocalCrag/LocalCragApp/issues/1692)) ([ce962fd](https://github.com/LocalCrag/LocalCragApp/commit/ce962fd7bc89941795fcd39f282c6fdf98cc7877))
* **rock-explorer:** bind the created-by filter input to the filter state ([#1803](https://github.com/LocalCrag/LocalCragApp/issues/1803)) ([94fc705](https://github.com/LocalCrag/LocalCragApp/commit/94fc705823eb2b16b4423db0ecd3e8c4bca8e9d2))
* **rock-explorer:** delete a draft on the server after it was deleted offline ([#1776](https://github.com/LocalCrag/LocalCragApp/issues/1776)) ([a247001](https://github.com/LocalCrag/LocalCragApp/commit/a24700190c3d7ecdd3a1e357bcd7f5b0590225b4))
* **rock-explorer:** delete gallery images when their feature is deleted ([#1703](https://github.com/LocalCrag/LocalCragApp/issues/1703)) ([43e1014](https://github.com/LocalCrag/LocalCragApp/commit/43e101431d7f812c741bbd0ce8f0d74a25f535af))
* **rock-explorer:** don't resolve other members' draft features in mentions ([#1603](https://github.com/LocalCrag/LocalCragApp/issues/1603)) ([6e14101](https://github.com/LocalCrag/LocalCragApp/commit/6e1410142836968c50d695d234f71cc515597595))
* **rock-explorer:** handle the first map click after dragging a vertex ([#1805](https://github.com/LocalCrag/LocalCragApp/issues/1805)) ([327d009](https://github.com/LocalCrag/LocalCragApp/commit/327d0096ed1818c19cabbce0b0fd56398313a9c2))
* **rock-explorer:** keep edit info of a draft when saving it offline ([#1807](https://github.com/LocalCrag/LocalCragApp/issues/1807)) ([826ddb4](https://github.com/LocalCrag/LocalCragApp/commit/826ddb491ae745037d3585ca50ce640c075df834))
* **rock-explorer:** keep features above a reordered map overlay ([#1792](https://github.com/LocalCrag/LocalCragApp/issues/1792)) ([15a323a](https://github.com/LocalCrag/LocalCragApp/commit/15a323ad139b092ee60835caba54de1fd9124807))
* **rock-explorer:** keep local drafts separate per user ([#1789](https://github.com/LocalCrag/LocalCragApp/issues/1789)) ([ba0103a](https://github.com/LocalCrag/LocalCragApp/commit/ba0103a91df36a5af89c36741cf54d5eda28b1d9))
* **rock-explorer:** keep photo pins of other drafts out of a draft's polygon ([#1772](https://github.com/LocalCrag/LocalCragApp/issues/1772)) ([de12afc](https://github.com/LocalCrag/LocalCragApp/commit/de12afc94a2bc9718abcaa793d7a0417c18704ad))
* **rock-explorer:** keep recording on temporary gps errors ([#1806](https://github.com/LocalCrag/LocalCragApp/issues/1806)) ([b8ff768](https://github.com/LocalCrag/LocalCragApp/commit/b8ff76894950d7396cecf98ce732adbb9b2461ce))
* **rock-explorer:** keep recording when another draft hits a device lock ([#1808](https://github.com/LocalCrag/LocalCragApp/issues/1808)) ([5bf0bf0](https://github.com/LocalCrag/LocalCragApp/commit/5bf0bf0bcfe23e95cf8742ec885c83ab8f070624))
* **rock-explorer:** keep the list on a page with rows when the features shrink ([#1799](https://github.com/LocalCrag/LocalCragApp/issues/1799)) ([8398013](https://github.com/LocalCrag/LocalCragApp/commit/839801353ef4362c361153b1be66e4b150d8b19b))
* **rock-explorer:** keep the recorded track after closing the panel or switching the map style ([#1800](https://github.com/LocalCrag/LocalCragApp/issues/1800)) ([6712991](https://github.com/LocalCrag/LocalCragApp/commit/6712991761e0913bac8ed51381a394406c6bcf03))
* **rock-explorer:** keep topo links and parking sites of a recording draft ([#1762](https://github.com/LocalCrag/LocalCragApp/issues/1762)) ([e943c2b](https://github.com/LocalCrag/LocalCragApp/commit/e943c2bce89f1576aaaf2adcfabff26e1e635980))
* **rock-explorer:** make the first sync of a draft idempotent ([#1787](https://github.com/LocalCrag/LocalCragApp/issues/1787)) ([c9f60e0](https://github.com/LocalCrag/LocalCragApp/commit/c9f60e08a6e5597808254948960b21a861d94dce))
* **rock-explorer:** publish a recording with collinear anchors as a point ([#1802](https://github.com/LocalCrag/LocalCragApp/issues/1802)) ([ae5abcd](https://github.com/LocalCrag/LocalCragApp/commit/ae5abcdfb4d88a4f3db824bfaea6fdd488fcee2e))
* **rock-explorer:** save a recorded photo and its position in one request ([#1793](https://github.com/LocalCrag/LocalCragApp/issues/1793)) ([ca42824](https://github.com/LocalCrag/LocalCragApp/commit/ca42824fe26c63b25f2e2333a611cbd5b713e50d))
* **rock-explorer:** save misc tab of features with topo links ([#1741](https://github.com/LocalCrag/LocalCragApp/issues/1741)) ([4afabed](https://github.com/LocalCrag/LocalCragApp/commit/4afabed5e838e5be390a6c7aaa6652f171252876))
* **rock-explorer:** send edits made while a draft sync is in flight ([#1782](https://github.com/LocalCrag/LocalCragApp/issues/1782)) ([a937fde](https://github.com/LocalCrag/LocalCragApp/commit/a937fdedfce58d9c54a64eab21ad9a3feeeb247a))
* **rock-explorer:** send own device id for drafts pulled from the server ([#1768](https://github.com/LocalCrag/LocalCragApp/issues/1768)) ([a2e0923](https://github.com/LocalCrag/LocalCragApp/commit/a2e0923f981e84c3a29b8509ba50b0a3a49b05ef))
* **rock-explorer:** sort the potential and rock quality columns by rank ([#1796](https://github.com/LocalCrag/LocalCragApp/issues/1796)) ([f97fcb2](https://github.com/LocalCrag/LocalCragApp/commit/f97fcb206d0c2e00ca600daeb24c4d068f626ab6))
* **rock-explorer:** stop retrying permanent draft sync errors ([#1798](https://github.com/LocalCrag/LocalCragApp/issues/1798)) ([d1931ff](https://github.com/LocalCrag/LocalCragApp/commit/d1931ff3d3f1786b2c7f2fdc15fa0658220cccb2))
* **rock-explorer:** upload queued photos before publishing a draft ([#1748](https://github.com/LocalCrag/LocalCragApp/issues/1748)) ([56ac804](https://github.com/LocalCrag/LocalCragApp/commit/56ac8043bf874d64b141317e6c76cc942fbe3647))
* **scales:** don't change the cached scale when drawing the condensed bar chart ([#1745](https://github.com/LocalCrag/LocalCragApp/issues/1745)) ([f2e5ecd](https://github.com/LocalCrag/LocalCragApp/commit/f2e5ecd678ca78d5cadcd3926a06bc7e57b47101))
* **scales:** hide the delete button when creating a scale ([#1769](https://github.com/LocalCrag/LocalCragApp/issues/1769)) ([ea5bf18](https://github.com/LocalCrag/LocalCragApp/commit/ea5bf182cebe49e6261222538466f346ac781f33))
* **scales:** keep the scale cache unchanged when saving a scale fails ([#1755](https://github.com/LocalCrag/LocalCragApp/issues/1755)) ([90f24d5](https://github.com/LocalCrag/LocalCragApp/commit/90f24d5a3d644bea3da121788aef45350a97c790))
* **scales:** read rgb, hsl and short hex bracket colours for line highlights ([#1775](https://github.com/LocalCrag/LocalCragApp/issues/1775)) ([70a6e03](https://github.com/LocalCrag/LocalCragApp/commit/70a6e0304a57f3bce1cd5bb68c2aef397da46ba1))
* **scales:** show the scales menu entry to admins only ([#1765](https://github.com/LocalCrag/LocalCragApp/issues/1765)) ([8a2b1ee](https://github.com/LocalCrag/LocalCragApp/commit/8a2b1ee935b87ba11aa997b0342e57521ca249bd))
* **scales:** store stacked chart bracket colours as hex ([#1812](https://github.com/LocalCrag/LocalCragApp/issues/1812)) ([0e4cf26](https://github.com/LocalCrag/LocalCragApp/commit/0e4cf2632450a506ef31f56439e79a27b6048ae5)), references [#1775](https://github.com/LocalCrag/LocalCragApp/issues/1775)
* **search:** accept slashes in search queries and stop the spinner on errors ([#1713](https://github.com/LocalCrag/LocalCragApp/issues/1713)) ([e2e320b](https://github.com/LocalCrag/LocalCragApp/commit/e2e320b01692a6986cc8634d62f9aaec885676a4))
* **search:** apply publication visibility to recent searches ([#1633](https://github.com/LocalCrag/LocalCragApp/issues/1633)) ([73b7852](https://github.com/LocalCrag/LocalCragApp/commit/73b785234f9de580aa54715758c2ebdb1b30ec7a))
* **search:** ignore late responses for older queries in the search dialog ([#1754](https://github.com/LocalCrag/LocalCragApp/issues/1754)) ([736ea89](https://github.com/LocalCrag/LocalCragApp/commit/736ea89544f1352a541d1f95bf4c0cefd6dfebc3))
* **search:** load search results without one query per result ([#1736](https://github.com/LocalCrag/LocalCragApp/issues/1736)) ([5d00812](https://github.com/LocalCrag/LocalCragApp/commit/5d0081262663626a53afdfea06c9dccfe6d9dc67))
* **search:** rate-limit public search and cap query length ([#1573](https://github.com/LocalCrag/LocalCragApp/issues/1573)) ([cf04009](https://github.com/LocalCrag/LocalCragApp/commit/cf04009c98f1d26896590f4564302bb3ac31bf30))
* **todos:** drop the area filter when the crag filter changes ([#1757](https://github.com/LocalCrag/LocalCragApp/issues/1757)) ([aa61bfd](https://github.com/LocalCrag/LocalCragApp/commit/aa61bfdafdc77689a9ebc9ae1b80476256af69d3))
* **topo-quality:** do not score lines on archived topo images as drawn ([#1737](https://github.com/LocalCrag/LocalCragApp/issues/1737)) ([e99b3b0](https://github.com/LocalCrag/LocalCragApp/commit/e99b3b0c40d23cd6fb5b063f4ce306e648d83335))
* **topo-quality:** hide the old report when loading the quality report fails ([#1783](https://github.com/LocalCrag/LocalCragApp/issues/1783)) ([c65f5c4](https://github.com/LocalCrag/LocalCragApp/commit/c65f5c4288afc3e38ffdd9fb0375615f0708dfdd))
* **topo-quality:** pay no topo point for saving an unchanged portrait image ([#1722](https://github.com/LocalCrag/LocalCragApp/issues/1722)) ([04bb188](https://github.com/LocalCrag/LocalCragApp/commit/04bb1888c50deb65e3776728901c9885a19c5290))
* **topo-quality:** pay no topo points for restoring archived entries ([#1720](https://github.com/LocalCrag/LocalCragApp/issues/1720)) ([3aaeaec](https://github.com/LocalCrag/LocalCragApp/commit/3aaeaec999a68b1c7b4d72d9f18d4933d5aab4f5))
* **topo-quality:** show the points history through the current week ([#1735](https://github.com/LocalCrag/LocalCragApp/issues/1735)) ([8de6018](https://github.com/LocalCrag/LocalCragApp/commit/8de601843ea42f4f586ba216c284a713128483e8))
* **topo:** answer for secret slugs like for missing ones ([#1635](https://github.com/LocalCrag/LocalCragApp/issues/1635)) ([129fbd9](https://github.com/LocalCrag/LocalCragApp/commit/129fbd98b35ece1b9dac954fc92f5b96ffb977a9))
* **topo:** apply suggestion ban to climbed-project reports and rate-limit drafts ([#1580](https://github.com/LocalCrag/LocalCragApp/issues/1580)) ([29a1d37](https://github.com/LocalCrag/LocalCragApp/commit/29a1d37391352f6c32c964c47c4535d7703e2369))
* **topo:** apply the suggestion ban to existing drafts and path drawing ([#1637](https://github.com/LocalCrag/LocalCragApp/issues/1637)) ([26e468d](https://github.com/LocalCrag/LocalCragApp/commit/26e468dd57cca3e39647a478bca718217a67e675))
* **topo:** continue topo image multi-upload after a failed file ([#1752](https://github.com/LocalCrag/LocalCragApp/issues/1752)) ([6b3503e](https://github.com/LocalCrag/LocalCragApp/commit/6b3503e4b2ad52a7309123d68dcd13077646d9af))
* **topo:** count annual closure days from calendar dates ([#1739](https://github.com/LocalCrag/LocalCragApp/issues/1739)) ([c3e00b3](https://github.com/LocalCrag/LocalCragApp/commit/c3e00b3aee1cd28574cbe03b3c983c6985de1a9f))
* **topo:** count lines with an exact fa date in first ascents per year ([#1733](https://github.com/LocalCrag/LocalCragApp/issues/1733)) ([0db6dba](https://github.com/LocalCrag/LocalCragApp/commit/0db6dbaf670b785f48339d94642deeebb0bf17b9))
* **topo:** don't duplicate an unsaved map marker or closure schedule when it is edited ([#1708](https://github.com/LocalCrag/LocalCragApp/issues/1708)) ([61adf9b](https://github.com/LocalCrag/LocalCragApp/commit/61adf9b5d734d5988caa6f241e2e4c5ed2386034))
* **topo:** don't persist a rejected line update ([#1697](https://github.com/LocalCrag/LocalCragApp/issues/1697)) ([2eddaa7](https://github.com/LocalCrag/LocalCragApp/commit/2eddaa7cd51fb92623fe8eb2537833acd49bd634))
* **topo:** drop topo images of another view when the live wall fails to load ([#1830](https://github.com/LocalCrag/LocalCragApp/issues/1830)) ([11b67d1](https://github.com/LocalCrag/LocalCragApp/commit/11b67d17bf75d61b209c2a6dcdd36e42440c70ac))
* **topo:** fix seven form and list bugs found by new component tests ([#1693](https://github.com/LocalCrag/LocalCragApp/issues/1693)) ([4afb5c4](https://github.com/LocalCrag/LocalCragApp/commit/4afb5c429461d46e8039711ad1f5724ea225094d))
* **topo:** give new line paths the next order index for their line ([#1731](https://github.com/LocalCrag/LocalCragApp/issues/1731)) ([61f569b](https://github.com/LocalCrag/LocalCragApp/commit/61f569b79cdc0605aa5606e3c368190b01bfbf9b))
* **topo:** handle annual closures that start or end on feb 29 ([#1721](https://github.com/LocalCrag/LocalCragApp/issues/1721)) ([6e8b774](https://github.com/LocalCrag/LocalCragApp/commit/6e8b774a87dfaf7de5ea36bdbf400b92f509cd03))
* **topo:** hide the climbed filter from logged-out visitors ([#1804](https://github.com/LocalCrag/LocalCragApp/issues/1804)) ([aeefa6b](https://github.com/LocalCrag/LocalCragApp/commit/aeefa6b8da1c125a0155e84d68586e02b31aee15))
* **topo:** keep the list sort order and filters when the language is switched ([#1779](https://github.com/LocalCrag/LocalCragApp/issues/1779)) ([ea0f031](https://github.com/LocalCrag/LocalCragApp/commit/ea0f031ef6499e73735920e5bbfde2ad59702ad9))
* **topo:** keep the old file name when a line video upload fails ([#1788](https://github.com/LocalCrag/LocalCragApp/issues/1788)) ([681d655](https://github.com/LocalCrag/LocalCragApp/commit/681d655ed01143e66f9b9acc05f92c2412fcb1b0))
* **topo:** leave the loading state when saving a topo form fails ([#1725](https://github.com/LocalCrag/LocalCragApp/issues/1725)) ([79d800f](https://github.com/LocalCrag/LocalCragApp/commit/79d800fbef0034da422a34f087416c030f18083c))
* **topo:** load the closure state fresh instead of caching it for the session ([#1718](https://github.com/LocalCrag/LocalCragApp/issues/1718)) ([15a88b9](https://github.com/LocalCrag/LocalCragApp/commit/15a88b913a70e999b7499e63f37418e9fa22fe9d))
* **topo:** open the deep-linked suggestion review only once ([#1750](https://github.com/LocalCrag/LocalCragApp/issues/1750)) ([bc12f07](https://github.com/LocalCrag/LocalCragApp/commit/bc12f0781738c3803e733e4323d669e3f885956a))
* **topo:** open the not-found page when a line page's line is missing ([#1819](https://github.com/LocalCrag/LocalCragApp/issues/1819)) ([33fac73](https://github.com/LocalCrag/LocalCragApp/commit/33fac73a4888e7bd008a70397a47a96c5ea7dd9a))
* **topo:** recompute closure after moving a line, area, sector or topo image ([#1729](https://github.com/LocalCrag/LocalCragApp/issues/1729)) ([cd971db](https://github.com/LocalCrag/LocalCragApp/commit/cd971db0c282c7e7e958205449d7bf36ddcd9bff))
* **topo:** release leaked subscriptions and recover from failed requests in line and topo views ([#1822](https://github.com/LocalCrag/LocalCragApp/issues/1822)) ([88dae84](https://github.com/LocalCrag/LocalCragApp/commit/88dae849bc79caaebc39908888f6a851a28ec9fa))
* **topo:** release leaked subscriptions and recover from failed requests in topo pages ([#1824](https://github.com/LocalCrag/LocalCragApp/issues/1824)) ([ce62bd9](https://github.com/LocalCrag/LocalCragApp/commit/ce62bd998387c7de7251ca0d821dad14b00f9aaf))
* **topo:** resolve closure schedule ids only against the saved entity ([#1630](https://github.com/LocalCrag/LocalCragApp/issues/1630)) ([03cf288](https://github.com/LocalCrag/LocalCragApp/commit/03cf2886c4e5a0d4b845a19ddf7521f610df85d6))
* **topo:** send the grade distribution with the crag, sector and area lists ([#1764](https://github.com/LocalCrag/LocalCragApp/issues/1764)) ([7198d20](https://github.com/LocalCrag/LocalCragApp/commit/7198d204468807ec420d392cde4e8a6912d3acd4))
* **topo:** show a retry state when line and topo image pages fail to load ([#1827](https://github.com/LocalCrag/LocalCragApp/issues/1827)) ([6acefaf](https://github.com/LocalCrag/LocalCragApp/commit/6acefafc22b58c6768b5dc06350fb9e645de166c))
* **topo:** show a retry state when topo pages, lists and forms fail to load ([#1828](https://github.com/LocalCrag/LocalCragApp/issues/1828)) ([a7eb1e6](https://github.com/LocalCrag/LocalCragApp/commit/a7eb1e6800f1418aa86ccdabd0992d150efb053e))
* **topo:** show the area's closure reasons and permanent flag on its lines ([#1723](https://github.com/LocalCrag/LocalCragApp/issues/1723)) ([c08a30b](https://github.com/LocalCrag/LocalCragApp/commit/c08a30b68487273648f007af15b2e9226819f946))
* **topo:** show the line details when the ticks or todo request fails ([#1781](https://github.com/LocalCrag/LocalCragApp/issues/1781)) ([ba21a58](https://github.com/LocalCrag/LocalCragApp/commit/ba21a585408fea70d2165d998ec917bc3c16594a))
* **topo:** stop crag, sector and area pages from updating the header after leaving ([#1746](https://github.com/LocalCrag/LocalCragApp/issues/1746)) ([d22da3c](https://github.com/LocalCrag/LocalCragApp/commit/d22da3cff7411d221917a8cefb9ac4ee16835a9d))
* **topo:** stop the region form from storing the instance background image ([#1774](https://github.com/LocalCrag/LocalCragApp/issues/1774)) ([2698109](https://github.com/LocalCrag/LocalCragApp/commit/2698109027ead4efc30781214a1b58a67dab52ba))
* **topo:** update community grade and rating when a line is edited ([#1709](https://github.com/LocalCrag/LocalCragApp/issues/1709)) ([467fe7c](https://github.com/LocalCrag/LocalCragApp/commit/467fe7c8580d4db2b619e1189c87c653d99cf38f))
* **users:** create the dark mode observable of the user charts in an injection context ([#1747](https://github.com/LocalCrag/LocalCragApp/issues/1747)) ([4b105cb](https://github.com/LocalCrag/LocalCragApp/commit/4b105cba1d241bb5e490ba40aa999c4f89cd9185))
* **users:** keep moderators out of user management ([#1677](https://github.com/LocalCrag/LocalCragApp/issues/1677)) ([8704026](https://github.com/LocalCrag/LocalCragApp/commit/87040269b6eead64a8a51974edbbdd313beff6c7)), closes [#1551](https://github.com/LocalCrag/LocalCragApp/issues/1551)
* **users:** leave year-only ascents out of the session chart ([#1734](https://github.com/LocalCrag/LocalCragApp/issues/1734)) ([cfb7b13](https://github.com/LocalCrag/LocalCragApp/commit/cfb7b13cbe5644f5bcf085fb8c7e387532ba385b))
* **users:** request the completion statistics only once per load ([#1763](https://github.com/LocalCrag/LocalCragApp/issues/1763)) ([6e7270f](https://github.com/LocalCrag/LocalCragApp/commit/6e7270fcc8da1216c55da5e4020c5219eb25a2c8)), references [#1742](https://github.com/LocalCrag/LocalCragApp/issues/1742)
* **users:** require admin to resend the account-created mail ([#1577](https://github.com/LocalCrag/LocalCragApp/issues/1577)) ([a2267b2](https://github.com/LocalCrag/LocalCragApp/commit/a2267b2337dffebc38ea83eb72d7a6198b66379b))
* **users:** return only roles from the promote endpoint ([#1616](https://github.com/LocalCrag/LocalCragApp/issues/1616)) ([f6f634c](https://github.com/LocalCrag/LocalCragApp/commit/f6f634c4d79f5263ecdf2b0fb0f33ec02a816a6d))
* **users:** show the completion filters when several grade scales exist ([#1742](https://github.com/LocalCrag/LocalCragApp/issues/1742)) ([78d7b9e](https://github.com/LocalCrag/LocalCragApp/commit/78d7b9e93305774973d1f32a5656430e9c7c43d0))

### Documentation

* **core:** add the LocalCrag 2.0 upgrade guide ([#1538](https://github.com/LocalCrag/LocalCragApp/issues/1538)) ([52fab70](https://github.com/LocalCrag/LocalCragApp/commit/52fab706da0155bdd6d201261de38cc95080911e)), closes [#815](https://github.com/LocalCrag/LocalCragApp/issues/815), references [#1537](https://github.com/LocalCrag/LocalCragApp/issues/1537)

### Features

* **account:** end idle sessions and list logged-in devices ([#1680](https://github.com/LocalCrag/LocalCragApp/issues/1680)) ([4f67c8e](https://github.com/LocalCrag/LocalCragApp/commit/4f67c8ed54c84b6a24d50eb7ee45b6ea5b08e12f)), closes [#1560](https://github.com/LocalCrag/LocalCragApp/issues/1560)
* **account:** send a notice mail when sign-in credentials change ([#1679](https://github.com/LocalCrag/LocalCragApp/issues/1679)) ([c0e6e2a](https://github.com/LocalCrag/LocalCragApp/commit/c0e6e2a1e1b11a878d15cc8b15339d100742c8c5)), closes [#1559](https://github.com/LocalCrag/LocalCragApp/issues/1559)
* **core:** add optional NetworkPolicies to the Helm chart ([#1534](https://github.com/LocalCrag/LocalCragApp/issues/1534)) ([b455c50](https://github.com/LocalCrag/LocalCragApp/commit/b455c50d6892e3d54f6a760c99c8d90b4d5d9713))
* **core:** remove MinIO and the tools that migrated its files to SeaweedFS ([#1536](https://github.com/LocalCrag/LocalCragApp/issues/1536)) ([f19ee04](https://github.com/LocalCrag/LocalCragApp/commit/f19ee042d0a3709f35dfa21716422d2ac7799661)), references [#815](https://github.com/LocalCrag/LocalCragApp/issues/815) [#1290](https://github.com/LocalCrag/LocalCragApp/issues/1290)
* **core:** run Postgres 18 and upgrade existing Postgres 17 data on the first start ([#1537](https://github.com/LocalCrag/LocalCragApp/issues/1537)) ([019cf9c](https://github.com/LocalCrag/LocalCragApp/commit/019cf9c0deded6a3174aa70dc4709d456e3a1669)), references [#815](https://github.com/LocalCrag/LocalCragApp/issues/815) [#1536](https://github.com/LocalCrag/LocalCragApp/issues/1536)

### Reverts

* let only the superadmin change the Matomo tracker URL ([#1628](https://github.com/LocalCrag/LocalCragApp/issues/1628)) ([9405325](https://github.com/LocalCrag/LocalCragApp/commit/940532591daddef973daf234879d7c529bb9245b)), references [#1621](https://github.com/LocalCrag/LocalCragApp/issues/1621)

### BREAKING CHANGES

* **core:** LocalCrag 2.0 removes MinIO, runs Postgres 18 and
  connects to it with its own role. Before upgrading from 1.80.0, follow
  docs/upgrade-to-v2.md: uploads must already be in SeaweedFS, and the
  Helm Secret needs APP_DB_PASSWORD, appS3User and appS3Password (Compose:
  POSTGRES_APP_PASSWORD in .env); TOTP_ENCRYPTION_KEY is needed once
  anyone uses an authenticator app. Compose pins the image versions and
  runs Watchtower only when enabled.

  🤖 Generated with [Claude Code](https://claude.com/claude-code)

  ---------

# [1.80.0](https://github.com/LocalCrag/LocalCragApp/compare/v1.79.1...v1.80.0) (2026-12-16)


### Bug Fixes

* **core:** prevent moderators from modifying existing moderators ([#1492](https://github.com/LocalCrag/LocalCragApp/issues/1492)) ([d3b82eb](https://github.com/LocalCrag/LocalCragApp/commit/d3b82eb6a1d51f365d0a83ccf08f9994e0ce2c54))
* **rock-explorer:** fix Rock Explorer More panel clipping and UX on mobile ([#1491](https://github.com/LocalCrag/LocalCragApp/issues/1491)) ([3c6e0b0](https://github.com/LocalCrag/LocalCragApp/commit/3c6e0b0efeae127459f0092fef4cc01e59bee10c))


### Features

* **core:** show date of last password change in account settings ([#1490](https://github.com/LocalCrag/LocalCragApp/issues/1490)) ([6a2d8fd](https://github.com/LocalCrag/LocalCragApp/commit/6a2d8fd6b2600ef1057a045bde802f57f67a0aac))

## [1.79.1](https://github.com/LocalCrag/LocalCragApp/compare/v1.79.0...v1.79.1) (2026-12-15)


### Bug Fixes

* **condicaster:** fix condicaster displaying stale data ([#1488](https://github.com/LocalCrag/LocalCragApp/issues/1488)) ([f9a2c24](https://github.com/LocalCrag/LocalCragApp/commit/f9a2c24d75801265f103f4a8b4d360ea5b9fdd1c))
* **topo:** show missing line numbers for single point line paths in topo image list ([#1489](https://github.com/LocalCrag/LocalCragApp/issues/1489)) ([2cde7e8](https://github.com/LocalCrag/LocalCragApp/commit/2cde7e8395080bd1242d7a57ac27b6885fb2ca88)), closes [#1481](https://github.com/LocalCrag/LocalCragApp/issues/1481)

# [1.79.0](https://github.com/LocalCrag/LocalCragApp/compare/v1.78.1...v1.79.0) (2026-12-14)


### Bug Fixes

* **core:** revoke sessions on password change ([#1480](https://github.com/LocalCrag/LocalCragApp/issues/1480)) ([c695402](https://github.com/LocalCrag/LocalCragApp/commit/c6954029731bb74e35d90bb7180ad141eb8fef49))
* **deps:** update frontend (non-major) ([#1483](https://github.com/LocalCrag/LocalCragApp/issues/1483)) ([01b611d](https://github.com/LocalCrag/LocalCragApp/commit/01b611dcdfc9c583074d6160da18bb61a227725c)), closes [#8203](https://github.com/LocalCrag/LocalCragApp/issues/8203)


### Features

* **core:** support passkey-only accounts and activation/reset improvements ([#1487](https://github.com/LocalCrag/LocalCragApp/issues/1487)) ([baf40ed](https://github.com/LocalCrag/LocalCragApp/commit/baf40eda7d6cbe7fa727271383d92638b94d1f7f))

## [1.78.1](https://github.com/LocalCrag/LocalCragApp/compare/v1.78.0...v1.78.1) (2026-12-10)


### Bug Fixes

* **core:** fix possible path traversal attack and add mail rate limits ([#1479](https://github.com/LocalCrag/LocalCragApp/issues/1479)) ([2c0b78d](https://github.com/LocalCrag/LocalCragApp/commit/2c0b78df696bd189890ffc80cdd3373e01f09aaf))

# [1.78.0](https://github.com/LocalCrag/LocalCragApp/compare/v1.77.0...v1.78.0) (2026-12-08)


### Bug Fixes

* **core:** fix an issue where help tooltips could not be opened on mobile devices ([#1477](https://github.com/LocalCrag/LocalCragApp/issues/1477)) ([45d28f7](https://github.com/LocalCrag/LocalCragApp/commit/45d28f76af34c7753c128f1ad9e9742cf43b6952)), closes [#1472](https://github.com/LocalCrag/LocalCragApp/issues/1472)
* **topo-quality:** fix line style property set ([#1476](https://github.com/LocalCrag/LocalCragApp/issues/1476)) ([1f027c7](https://github.com/LocalCrag/LocalCragApp/commit/1f027c75a129158ab3d308f0249a47ac34995fab)), closes [#1474](https://github.com/LocalCrag/LocalCragApp/issues/1474)


### Features

* **backup:** implement one-shot restore functionality for snapshots ([#1469](https://github.com/LocalCrag/LocalCragApp/issues/1469)) ([dc16700](https://github.com/LocalCrag/LocalCragApp/commit/dc167004858d9a72fa37e611fb607a66d228d6e9))
* **maps:** optimize gps selection to use a map based approach ([#1475](https://github.com/LocalCrag/LocalCragApp/issues/1475)) ([e8155ee](https://github.com/LocalCrag/LocalCragApp/commit/e8155ee196947d8682cb2ffcf5c64d3d1ee66471)), closes [#1445](https://github.com/LocalCrag/LocalCragApp/issues/1445)

# [1.77.0](https://github.com/LocalCrag/LocalCragApp/compare/v1.76.0...v1.77.0) (2026-12-06)


### Bug Fixes

* **core:** pressing enter in the login forms and other now submits the forms ([#1467](https://github.com/LocalCrag/LocalCragApp/issues/1467)) ([35c630e](https://github.com/LocalCrag/LocalCragApp/commit/35c630e258f0a16d2c41e60a0bc17698383401eb))
* **map:** rock explorer now triggers the context menu on mobile devices longpress ([#1466](https://github.com/LocalCrag/LocalCragApp/issues/1466)) ([dd384c0](https://github.com/LocalCrag/LocalCragApp/commit/dd384c09694d41f05050bb30e7b1481398ff6884))


### Features

* **condicaster:** add CondiCaster quota page ([#1464](https://github.com/LocalCrag/LocalCragApp/issues/1464)) ([707279e](https://github.com/LocalCrag/LocalCragApp/commit/707279e2762dde68f8337fe434cc62c56a995062)), closes [#1360](https://github.com/LocalCrag/LocalCragApp/issues/1360)
* **core:** add possibility to swipe away toast notifications ([#1465](https://github.com/LocalCrag/LocalCragApp/issues/1465)) ([9abbd96](https://github.com/LocalCrag/LocalCragApp/commit/9abbd9634e95671ba2094f3beaae051fb82eb989))
* **topo:** add possibility to add closed project owners ([#1461](https://github.com/LocalCrag/LocalCragApp/issues/1461)) ([921bf1d](https://github.com/LocalCrag/LocalCragApp/commit/921bf1d57bfeb1f5b6e790394baad2991c34afcf)), closes [#1393](https://github.com/LocalCrag/LocalCragApp/issues/1393)
* **topo:** controversy page now lists lines with multiple FA logs ([#1462](https://github.com/LocalCrag/LocalCragApp/issues/1462)) ([c1fc860](https://github.com/LocalCrag/LocalCragApp/commit/c1fc8608ac8affca4883387f5a67b618fac58a3b)), closes [#1384](https://github.com/LocalCrag/LocalCragApp/issues/1384)
* **topo:** controversy pages now list lines that have an FA log earlier then the lines manual entered FA ([#1463](https://github.com/LocalCrag/LocalCragApp/issues/1463)) ([31a10bd](https://github.com/LocalCrag/LocalCragApp/commit/31a10bd52c101669dab1ae3ba0d43a17dcea7a20)), closes [#1383](https://github.com/LocalCrag/LocalCragApp/issues/1383)
* **topo:** optimize line path editor UI and UX ([#1468](https://github.com/LocalCrag/LocalCragApp/issues/1468)) ([3a4daed](https://github.com/LocalCrag/LocalCragApp/commit/3a4daed9e665b6a9b35353df10ed550d0666a01f))
* **topo:** the project climbed feature now creates suggestions ([#1460](https://github.com/LocalCrag/LocalCragApp/issues/1460)) ([7d0f4b2](https://github.com/LocalCrag/LocalCragApp/commit/7d0f4b21340c5ecdc04d2a7cbee84dc13ab95073)), closes [#1395](https://github.com/LocalCrag/LocalCragApp/issues/1395)

# [1.76.0](https://github.com/LocalCrag/LocalCragApp/compare/v1.75.0...v1.76.0) (2026-12-04)


### Bug Fixes

* **comments:** fix comment UI on mobile devices ([#1453](https://github.com/LocalCrag/LocalCragApp/issues/1453)) ([000f472](https://github.com/LocalCrag/LocalCragApp/commit/000f4724f7b506a2e7892ee0410ac4d1f02b6b24)), closes [#1451](https://github.com/LocalCrag/LocalCragApp/issues/1451)
* **core:** fix issue where mentions in the WYSIWYG editor could not be deleted ([#1457](https://github.com/LocalCrag/LocalCragApp/issues/1457)) ([5c29e30](https://github.com/LocalCrag/LocalCragApp/commit/5c29e30fa40ff556762327840ab39020dba62f8c)), closes [#1454](https://github.com/LocalCrag/LocalCragApp/issues/1454)


### Features

* **core:** add file dropzones ([#1458](https://github.com/LocalCrag/LocalCragApp/issues/1458)) ([91ab109](https://github.com/LocalCrag/LocalCragApp/commit/91ab1099804775351fbd193f06d4117fbfa7e6f1)), closes [#1407](https://github.com/LocalCrag/LocalCragApp/issues/1407)
* **core:** add option to add rock explorer, topo quality and controversies as menu items ([#1456](https://github.com/LocalCrag/LocalCragApp/issues/1456)) ([60c4235](https://github.com/LocalCrag/LocalCragApp/commit/60c42357f8391c223492c4e14b5f9e5660a0ecc7)), closes [#1406](https://github.com/LocalCrag/LocalCragApp/issues/1406)
* **core:** optimize registration ceremony ([#1452](https://github.com/LocalCrag/LocalCragApp/issues/1452)) ([45ba3c5](https://github.com/LocalCrag/LocalCragApp/commit/45ba3c599ae235838591d5954c40979752b4e0f9)), closes [#1375](https://github.com/LocalCrag/LocalCragApp/issues/1375)
* **gym:** allow line paths with only one anchor for birds perspective topo images in gyms ([#1455](https://github.com/LocalCrag/LocalCragApp/issues/1455)) ([6454c93](https://github.com/LocalCrag/LocalCragApp/commit/6454c93e1410d2317c38242e02d5721fae0fb8d8)), closes [#1371](https://github.com/LocalCrag/LocalCragApp/issues/1371)
* **topo:** add a video link with count in the line detail card ([#1459](https://github.com/LocalCrag/LocalCragApp/issues/1459)) ([fe6ba20](https://github.com/LocalCrag/LocalCragApp/commit/fe6ba2055f5bb1a2b39ae3b516bb478aa8594f5b)), closes [#1400](https://github.com/LocalCrag/LocalCragApp/issues/1400)
* **topo:** enhance video handling ([#1450](https://github.com/LocalCrag/LocalCragApp/issues/1450)) ([55bd8c8](https://github.com/LocalCrag/LocalCragApp/commit/55bd8c8338b2784f144c600b6de2dfb75fa6842e)), closes [#1397](https://github.com/LocalCrag/LocalCragApp/issues/1397)

# [1.75.0](https://github.com/LocalCrag/LocalCragApp/compare/v1.74.0...v1.75.0) (2026-12-03)


### Features

* **core:** allow mentions in wysiwyg editors ([#1449](https://github.com/LocalCrag/LocalCragApp/issues/1449)) ([49f2554](https://github.com/LocalCrag/LocalCragApp/commit/49f2554fb5ff2a0f2177118742dd12e116d93850)), closes [#1359](https://github.com/LocalCrag/LocalCragApp/issues/1359)
* **topo:** add underclings as new hold type ([#1448](https://github.com/LocalCrag/LocalCragApp/issues/1448)) ([5ff3e5c](https://github.com/LocalCrag/LocalCragApp/commit/5ff3e5c87f35930edd6b6262be180c6f1d7b3f5e)), closes [#1368](https://github.com/LocalCrag/LocalCragApp/issues/1368)

# [1.74.0](https://github.com/LocalCrag/LocalCragApp/compare/v1.73.2...v1.74.0) (2026-12-03)


### Bug Fixes

* **auth:** fix email change cancellation route ([#1447](https://github.com/LocalCrag/LocalCragApp/issues/1447)) ([c41701f](https://github.com/LocalCrag/LocalCragApp/commit/c41701f5917fdc4a07c9004bc8dc1efebcddf55b))
* **backup:** update backup storage paths ([#1442](https://github.com/LocalCrag/LocalCragApp/issues/1442)) ([c87b0f4](https://github.com/LocalCrag/LocalCragApp/commit/c87b0f46f6429f80f0fd55c261be495469538cda)), closes [#1405](https://github.com/LocalCrag/LocalCragApp/issues/1405)
* **core:** add missing disk usage graph total ([#1432](https://github.com/LocalCrag/LocalCragApp/issues/1432)) ([dbb6fdf](https://github.com/LocalCrag/LocalCragApp/commit/dbb6fdfae061bbd9462c137fa98dc32771c2fcb2)), closes [#1362](https://github.com/LocalCrag/LocalCragApp/issues/1362)
* **core:** fix error thrown by already initialized matomo trackers ([#1428](https://github.com/LocalCrag/LocalCragApp/issues/1428)) ([75668f5](https://github.com/LocalCrag/LocalCragApp/commit/75668f5a15507c37d64cb9cd854d966140ed82ab)), closes [#1410](https://github.com/LocalCrag/LocalCragApp/issues/1410)
* **core:** fix privacy issues in api and auth flows ([#1446](https://github.com/LocalCrag/LocalCragApp/issues/1446)) ([4534fc5](https://github.com/LocalCrag/LocalCragApp/commit/4534fc50ae3a71ac6f939a8d30738cf82923ed3f)), closes [#1438](https://github.com/LocalCrag/LocalCragApp/issues/1438)
* **core:** update Dockerfile to correctly read APP_VERSION ([#1443](https://github.com/LocalCrag/LocalCragApp/issues/1443)) ([219a95c](https://github.com/LocalCrag/LocalCragApp/commit/219a95c92813ce1c88b2b342ca9a24d641aa293a)), closes [#1396](https://github.com/LocalCrag/LocalCragApp/issues/1396)
* **gallery:** fix gallery lightbox images being too small on mobile ([#1424](https://github.com/LocalCrag/LocalCragApp/issues/1424)) ([6f2da14](https://github.com/LocalCrag/LocalCragApp/commit/6f2da146817808c86717f461d7e6f1735773c26a)), closes [#1415](https://github.com/LocalCrag/LocalCragApp/issues/1415)
* **notifications:** add missing notifications title for moderator game ([#1436](https://github.com/LocalCrag/LocalCragApp/issues/1436)) ([db062a4](https://github.com/LocalCrag/LocalCragApp/commit/db062a4befbe44739e90b0b7b3feff9474eb5a4a)), closes [#1411](https://github.com/LocalCrag/LocalCragApp/issues/1411)
* **notifications:** fix broken infinite scroll of notifications list ([#1435](https://github.com/LocalCrag/LocalCragApp/issues/1435)) ([62eb776](https://github.com/LocalCrag/LocalCragApp/commit/62eb77621896bec89194762906b7bede5e5737b3)), closes [#1377](https://github.com/LocalCrag/LocalCragApp/issues/1377)
* **reactions:** fix reaction panel closing immediately on mobile ([#1433](https://github.com/LocalCrag/LocalCragApp/issues/1433)) ([9e4c86d](https://github.com/LocalCrag/LocalCragApp/commit/9e4c86db0b889151bd0894dbc7f4ff93451a4f50)), closes [#1392](https://github.com/LocalCrag/LocalCragApp/issues/1392)
* **rock-explorer:** fix broken rock explorer lightbox UI ([#1426](https://github.com/LocalCrag/LocalCragApp/issues/1426)) ([ec93ea0](https://github.com/LocalCrag/LocalCragApp/commit/ec93ea07d27574501a698eee6c5d19c88848030b)), closes [#1414](https://github.com/LocalCrag/LocalCragApp/issues/1414)
* **rock-explorer:** fix issue with not being able to select a polygon if another one overlaps it ([#1440](https://github.com/LocalCrag/LocalCragApp/issues/1440)) ([0bcc39e](https://github.com/LocalCrag/LocalCragApp/commit/0bcc39e722a4c341054d119e314ea9735be7b23d)), closes [#1374](https://github.com/LocalCrag/LocalCragApp/issues/1374)
* **rock-explorer:** fix wrong German labels ([#1439](https://github.com/LocalCrag/LocalCragApp/issues/1439)) ([afbd5a4](https://github.com/LocalCrag/LocalCragApp/commit/afbd5a4c86a6c518b0bd25877141fe4108dec2ba)), closes [#1373](https://github.com/LocalCrag/LocalCragApp/issues/1373)
* **topo-quality:** fix invalid topo point reward for publishing a suggestion ([#1430](https://github.com/LocalCrag/LocalCragApp/issues/1430)) ([81370f7](https://github.com/LocalCrag/LocalCragApp/commit/81370f7a3d4cde06de86a2112281402faf756ad5)), closes [#1363](https://github.com/LocalCrag/LocalCragApp/issues/1363)
* **topo:** enhance line hover interactions with pointer events ([#1425](https://github.com/LocalCrag/LocalCragApp/issues/1425)) ([4960b0b](https://github.com/LocalCrag/LocalCragApp/commit/4960b0b52befdb0b0e4d0e793de238f12bac7414)), closes [#1412](https://github.com/LocalCrag/LocalCragApp/issues/1412)
* **topo:** fix ascent list chip spacing ([#1429](https://github.com/LocalCrag/LocalCragApp/issues/1429)) ([ca0aa38](https://github.com/LocalCrag/LocalCragApp/commit/ca0aa38b8ffec07474565b77dfddc313c12ff6c6)), closes [#1390](https://github.com/LocalCrag/LocalCragApp/issues/1390)
* **topo:** fix display of assumes project grade displays ([#1427](https://github.com/LocalCrag/LocalCragApp/issues/1427)) ([8421464](https://github.com/LocalCrag/LocalCragApp/commit/84214646594777aac6f97758c9c5786269668386)), closes [#1408](https://github.com/LocalCrag/LocalCragApp/issues/1408)
* **topo:** fix topo image line list context menu ([#1431](https://github.com/LocalCrag/LocalCragApp/issues/1431)) ([a2998c8](https://github.com/LocalCrag/LocalCragApp/commit/a2998c83232092fedc9a77a1a2942ac8e8a88f17)), closes [#1391](https://github.com/LocalCrag/LocalCragApp/issues/1391)
* **topo:** fix topo image upload button width ([#1437](https://github.com/LocalCrag/LocalCragApp/issues/1437)) ([74453bb](https://github.com/LocalCrag/LocalCragApp/commit/74453bbcffb5e8360575e6464507af3893601f30)), closes [#1398](https://github.com/LocalCrag/LocalCragApp/issues/1398)


### Features

* **core:** enhance user table with more information ([#1434](https://github.com/LocalCrag/LocalCragApp/issues/1434)) ([e43f71e](https://github.com/LocalCrag/LocalCragApp/commit/e43f71e6e3260369dac8c4412ca7775821118344)), closes [#1367](https://github.com/LocalCrag/LocalCragApp/issues/1367)

## [1.73.2](https://github.com/LocalCrag/LocalCragApp/compare/v1.73.1...v1.73.2) (2026-12-02)


### Bug Fixes

* **core:** fix clipping issues with long text in headers ([#1417](https://github.com/LocalCrag/LocalCragApp/issues/1417)) ([d047517](https://github.com/LocalCrag/LocalCragApp/commit/d047517ee1215003a9a3247813150c4ae12e941d)), closes [#1381](https://github.com/LocalCrag/LocalCragApp/issues/1381)
* **core:** prevent password manager autocomplete for most inputs ([#1416](https://github.com/LocalCrag/LocalCragApp/issues/1416)) ([e4ac8c7](https://github.com/LocalCrag/LocalCragApp/commit/e4ac8c77d07290884b29361eb45a8d8af120510a)), closes [#1361](https://github.com/LocalCrag/LocalCragApp/issues/1361)
* **gallery:** use correct edit image label ([#1422](https://github.com/LocalCrag/LocalCragApp/issues/1422)) ([d83ff6a](https://github.com/LocalCrag/LocalCragApp/commit/d83ff6a0d95645251a95e3bcfc9a3cbc072a4172))
* **rankings:** viewing rankings in a secret spots now automatically enables the secret spot toggle ([#1420](https://github.com/LocalCrag/LocalCragApp/issues/1420)) ([bbd22e2](https://github.com/LocalCrag/LocalCragApp/commit/bbd22e278a8d8fe426e1a1ba9c44a57bc8d54bc7)), closes [#1409](https://github.com/LocalCrag/LocalCragApp/issues/1409)
* **rock-explorer:** fix wrong German translations of unexplored spots ([#1421](https://github.com/LocalCrag/LocalCragApp/issues/1421)) ([650662d](https://github.com/LocalCrag/LocalCragApp/commit/650662d38075b6c3a08911774bd5d3c7cadea569)), closes [#1394](https://github.com/LocalCrag/LocalCragApp/issues/1394)
* **topo:** hide title and description of topo images in line detail view ([#1418](https://github.com/LocalCrag/LocalCragApp/issues/1418)) ([de7edbc](https://github.com/LocalCrag/LocalCragApp/commit/de7edbcd5cba193c7b590d3ffba2b172bf8a4e71)), closes [#1366](https://github.com/LocalCrag/LocalCragApp/issues/1366)
* **topo:** prevent warning alert for duplicate line names from getting too long ([#1419](https://github.com/LocalCrag/LocalCragApp/issues/1419)) ([6e4b960](https://github.com/LocalCrag/LocalCragApp/commit/6e4b960e3068032952a0686611c11fe36e81438a)), closes [#1364](https://github.com/LocalCrag/LocalCragApp/issues/1364)

## [1.73.1](https://github.com/LocalCrag/LocalCragApp/compare/v1.73.0...v1.73.1) (2026-11-30)


### Bug Fixes

* **deps:** update frontend (non-major) ([#1357](https://github.com/LocalCrag/LocalCragApp/issues/1357)) ([dba33e6](https://github.com/LocalCrag/LocalCragApp/commit/dba33e60a4e5cce7bcf2dd9c0d38f067b470b9b7)), closes [#8203](https://github.com/LocalCrag/LocalCragApp/issues/8203)

# [1.73.0](https://github.com/LocalCrag/LocalCragApp/compare/v1.72.2...v1.73.0) (2026-11-22)


### Features

* **topo:** remember past condi caster days for showing condi history ([#1352](https://github.com/LocalCrag/LocalCragApp/issues/1352)) ([9a47c6a](https://github.com/LocalCrag/LocalCragApp/commit/9a47c6a9ca023cfcda3705185cac745ca92aefd7))

## [1.72.2](https://github.com/LocalCrag/LocalCragApp/compare/v1.72.1...v1.72.2) (2026-11-22)


### Bug Fixes

* **core:** move CondiCaster api config from env var to instance setting ([#1351](https://github.com/LocalCrag/LocalCragApp/issues/1351)) ([38ef393](https://github.com/LocalCrag/LocalCragApp/commit/38ef393cb6b49bbec1a9e284786df05e4f2f3054))

## [1.72.1](https://github.com/LocalCrag/LocalCragApp/compare/v1.72.0...v1.72.1) (2026-11-22)


### Bug Fixes

* **core:** fix misinterpreted tab clicks on mobile ([#1350](https://github.com/LocalCrag/LocalCragApp/issues/1350)) ([e950dab](https://github.com/LocalCrag/LocalCragApp/commit/e950dab4a0318d05f6c0290d8b982c1bc36b7ea3))

# [1.72.0](https://github.com/LocalCrag/LocalCragApp/compare/v1.71.1...v1.72.0) (2026-11-22)


### Features

* **core:** replace UI component library ([#1347](https://github.com/LocalCrag/LocalCragApp/issues/1347)) ([a6e3509](https://github.com/LocalCrag/LocalCragApp/commit/a6e3509c9114e119c1e5838d5b106b2657ce1c1f))
* **topo:** replace blocweather with CondiCaster ([#1349](https://github.com/LocalCrag/LocalCragApp/issues/1349)) ([f1b9aee](https://github.com/LocalCrag/LocalCragApp/commit/f1b9aeeb5ce3ee0a196f4175ebfd15b208b47cae))

## [1.71.1](https://github.com/LocalCrag/LocalCragApp/compare/v1.71.0...v1.71.1) (2026-11-08)


### Bug Fixes

* **topo:** update tabu hold opacity for better visibility ([#1346](https://github.com/LocalCrag/LocalCragApp/issues/1346)) ([563d085](https://github.com/LocalCrag/LocalCragApp/commit/563d085d012bc904f732c30363f2922f9ae8c4a5)), closes [#1344](https://github.com/LocalCrag/LocalCragApp/issues/1344)

# [1.71.0](https://github.com/LocalCrag/LocalCragApp/compare/v1.70.0...v1.71.0) (2026-11-07)


### Features

* **account:** add session progression chart in gym mode ([#1342](https://github.com/LocalCrag/LocalCragApp/issues/1342)) ([335ff7d](https://github.com/LocalCrag/LocalCragApp/commit/335ff7d5674f266a1b1413c18544c7c6172d3b2f)), closes [#595](https://github.com/LocalCrag/LocalCragApp/issues/595)
* **topo:** add community grade diagram and rating breakdown for lines ([#1343](https://github.com/LocalCrag/LocalCragApp/issues/1343)) ([b14a664](https://github.com/LocalCrag/LocalCragApp/commit/b14a6641c977436cb1750d2536e99c5c602796d4)), closes [#688](https://github.com/LocalCrag/LocalCragApp/issues/688)

# [1.70.0](https://github.com/LocalCrag/LocalCragApp/compare/v1.69.0...v1.70.0) (2026-11-07)


### Features

* **core:** add option to activate soft gating ([#1340](https://github.com/LocalCrag/LocalCragApp/issues/1340)) ([a81248d](https://github.com/LocalCrag/LocalCragApp/commit/a81248d5a3172141c451ab60b2675dd98d8af98c)), closes [#858](https://github.com/LocalCrag/LocalCragApp/issues/858)
* **topo:** allow videos for ascents and allow video file upload ([#1339](https://github.com/LocalCrag/LocalCragApp/issues/1339)) ([d03fbd8](https://github.com/LocalCrag/LocalCragApp/commit/d03fbd85ac0feb7c8bcc03cdb02068469901a511)), closes [#765](https://github.com/LocalCrag/LocalCragApp/issues/765)

# [1.69.0](https://github.com/LocalCrag/LocalCragApp/compare/v1.68.0...v1.69.0) (2026-11-06)


### Features

* **core:** add option to nest header menus ([#1334](https://github.com/LocalCrag/LocalCragApp/issues/1334)) ([f94c58c](https://github.com/LocalCrag/LocalCragApp/commit/f94c58c540fc21ce642cd6f047016aba1c069d3a)), closes [#432](https://github.com/LocalCrag/LocalCragApp/issues/432)
* **core:** add passkey support and TOTP 2FA support ([#1338](https://github.com/LocalCrag/LocalCragApp/issues/1338)) ([b814e91](https://github.com/LocalCrag/LocalCragApp/commit/b814e91502fd906f761e83b53a77d67ff1e48b12)), closes [#644](https://github.com/LocalCrag/LocalCragApp/issues/644)
* **ranking:** introduce ranking separated by scale ([#1337](https://github.com/LocalCrag/LocalCragApp/issues/1337)) ([6ce7c22](https://github.com/LocalCrag/LocalCragApp/commit/6ce7c227fe199afbc55a39b47193a4ac42e5ed7d)), closes [#590](https://github.com/LocalCrag/LocalCragApp/issues/590)
* **topo:** add context menu for lines in topo image list view ([#1332](https://github.com/LocalCrag/LocalCragApp/issues/1332)) ([f7c487f](https://github.com/LocalCrag/LocalCragApp/commit/f7c487ff06f9784e4da74c1a942a6006559f01e4)), closes [#415](https://github.com/LocalCrag/LocalCragApp/issues/415)
* **topo:** add option to color lines by the scales stacked chart colors ([16234db](https://github.com/LocalCrag/LocalCragApp/commit/16234db7991f5704a167e2741277d4680b17b66b))
* **topo:** add option to hide diagrams for a scale ([#1333](https://github.com/LocalCrag/LocalCragApp/issues/1333)) ([ff93725](https://github.com/LocalCrag/LocalCragApp/commit/ff937258f56a9a727d5921d8958321fc68ab0ea6))
* **topo:** implement pagination for archived topo images ([#1330](https://github.com/LocalCrag/LocalCragApp/issues/1330)) ([ffef968](https://github.com/LocalCrag/LocalCragApp/commit/ffef9683d6e6712d9a0e0ec43cfa208e21c59ad7)), closes [#584](https://github.com/LocalCrag/LocalCragApp/issues/584)
* **topo:** optimize ui of topo image list view line property lists ([#1331](https://github.com/LocalCrag/LocalCragApp/issues/1331)) ([448cc44](https://github.com/LocalCrag/LocalCragApp/commit/448cc44854ce814241aeb6f2c9d1e1c9d5b4e2f3)), closes [#434](https://github.com/LocalCrag/LocalCragApp/issues/434)

# [1.68.0](https://github.com/LocalCrag/LocalCragApp/compare/v1.67.0...v1.68.0) (2026-10-29)


### Features

* **controversies:** add tool for analyzing rating and grade controversies between users and author ([#1329](https://github.com/LocalCrag/LocalCragApp/issues/1329)) ([9629c1e](https://github.com/LocalCrag/LocalCragApp/commit/9629c1e83ee9e3d47edae7c957fe84a0ecc37d56)), closes [#863](https://github.com/LocalCrag/LocalCragApp/issues/863)

# [1.67.0](https://github.com/LocalCrag/LocalCragApp/compare/v1.66.0...v1.67.0) (2026-10-28)


### Features

* **topo-quality:** add quality history view and weekly reports ([#1328](https://github.com/LocalCrag/LocalCragApp/issues/1328)) ([8853539](https://github.com/LocalCrag/LocalCragApp/commit/88535393c0302e6d9048e92406cc9b01446fd7e1)), closes [#1327](https://github.com/LocalCrag/LocalCragApp/issues/1327)

# [1.66.0](https://github.com/LocalCrag/LocalCragApp/compare/v1.65.0...v1.66.0) (2026-10-27)


### Features

* **quality-tool:** add topo quality measuring tool ([#1326](https://github.com/LocalCrag/LocalCragApp/issues/1326)) ([221e9e8](https://github.com/LocalCrag/LocalCragApp/commit/221e9e8ac4b7cf9a2664a60059d961cb5d39db09)), closes [#1107](https://github.com/LocalCrag/LocalCragApp/issues/1107)

# [1.65.0](https://github.com/LocalCrag/LocalCragApp/compare/v1.64.2...v1.65.0) (2026-10-24)


### Bug Fixes

* **topo:** fix confusing button labels in topo image list ([#1325](https://github.com/LocalCrag/LocalCragApp/issues/1325)) ([9e23ebf](https://github.com/LocalCrag/LocalCragApp/commit/9e23ebf40906b67ed371db7340bda0abb5d3168d))


### Features

* **topo:** add create line button to the topo image actions ([#1323](https://github.com/LocalCrag/LocalCragApp/issues/1323)) ([f0edf52](https://github.com/LocalCrag/LocalCragApp/commit/f0edf5289bc147505cccad466c7b154b4813df4c)), closes [#791](https://github.com/LocalCrag/LocalCragApp/issues/791)
* **topo:** allow image and line suggestions by non-moderators ([#1324](https://github.com/LocalCrag/LocalCragApp/issues/1324)) ([31fd2e8](https://github.com/LocalCrag/LocalCragApp/commit/31fd2e8d84183c267d5c794a3f50c4eebb86562d)), closes [#125](https://github.com/LocalCrag/LocalCragApp/issues/125)
* **topo:** allow uploading multiple topo images at once outside of the batch editor ([#1322](https://github.com/LocalCrag/LocalCragApp/issues/1322)) ([c61b9d2](https://github.com/LocalCrag/LocalCragApp/commit/c61b9d29a35b90c7d1e2b94f65832276697f4f21)), closes [#898](https://github.com/LocalCrag/LocalCragApp/issues/898)

## [1.64.2](https://github.com/LocalCrag/LocalCragApp/compare/v1.64.1...v1.64.2) (2026-10-19)


### Bug Fixes

* **topo:** fix topo image line numbering when there are variants ([#1320](https://github.com/LocalCrag/LocalCragApp/issues/1320)) ([c4af78c](https://github.com/LocalCrag/LocalCragApp/commit/c4af78cc8de02bca659c93d019531978328fe6c4))

## [1.64.1](https://github.com/LocalCrag/LocalCragApp/compare/v1.64.0...v1.64.1) (2026-10-19)


### Bug Fixes

* **topo:** fix issue with low resolution topo images ([#1319](https://github.com/LocalCrag/LocalCragApp/issues/1319)) ([746ba71](https://github.com/LocalCrag/LocalCragApp/commit/746ba7100a9bb760dc7970fc84b82c074624c4e9))

# [1.64.0](https://github.com/LocalCrag/LocalCragApp/compare/v1.63.0...v1.64.0) (2026-10-18)


### Features

* **core:** add option to configure the landing page ([#1314](https://github.com/LocalCrag/LocalCragApp/issues/1314)) ([db7570e](https://github.com/LocalCrag/LocalCragApp/commit/db7570ed361e73bb188f14445a1d6a95cf0dffcf)), closes [#561](https://github.com/LocalCrag/LocalCragApp/issues/561)
* **core:** implement image rotation and cropping functionality ([#1312](https://github.com/LocalCrag/LocalCragApp/issues/1312)) ([8505e4c](https://github.com/LocalCrag/LocalCragApp/commit/8505e4cf4d4e7e75257e3658a7589a9f7b9d1175)), closes [#98](https://github.com/LocalCrag/LocalCragApp/issues/98)
* **todos:** add option to directly assign a todo priority when creating it ([#1316](https://github.com/LocalCrag/LocalCragApp/issues/1316)) ([27f220b](https://github.com/LocalCrag/LocalCragApp/commit/27f220bfed3ca2fcbdef92aa605ca3e344f8d853)), closes [#428](https://github.com/LocalCrag/LocalCragApp/issues/428)
* **topo:** add possibility to mark lines as variants which hides them by default ([#1318](https://github.com/LocalCrag/LocalCragApp/issues/1318)) ([eda0597](https://github.com/LocalCrag/LocalCragApp/commit/eda05974f958caef9c4ad5b2bd2fd1f86fb37fc4)), closes [#1317](https://github.com/LocalCrag/LocalCragApp/issues/1317)
* **topo:** jump to edited topo image after adding a line ([#1313](https://github.com/LocalCrag/LocalCragApp/issues/1313)) ([eec24d8](https://github.com/LocalCrag/LocalCragApp/commit/eec24d894c6e737fb2fea8367b8da0238a1f27c6)), closes [#224](https://github.com/LocalCrag/LocalCragApp/issues/224)
* **topo:** optimize line editor scaling on large screens ([#1315](https://github.com/LocalCrag/LocalCragApp/issues/1315)) ([08a52a0](https://github.com/LocalCrag/LocalCragApp/commit/08a52a0d3565d1e87d8894ae58ceddf949f52ced)), closes [#610](https://github.com/LocalCrag/LocalCragApp/issues/610)

# [1.63.0](https://github.com/LocalCrag/LocalCragApp/compare/v1.62.1...v1.63.0) (2026-10-15)


### Bug Fixes

* **topo:** enhance tag display and styling ([#1308](https://github.com/LocalCrag/LocalCragApp/issues/1308)) ([84ffe52](https://github.com/LocalCrag/LocalCragApp/commit/84ffe522b6ebe0fea20673a64f8f2a3a5bb3755d)), closes [#640](https://github.com/LocalCrag/LocalCragApp/issues/640)


### Features

* **core:** implement localStorage access handling ([#1310](https://github.com/LocalCrag/LocalCragApp/issues/1310)) ([dc49f96](https://github.com/LocalCrag/LocalCragApp/commit/dc49f960799bc57bb39e29e937e95585dcd30f0e)), closes [#465](https://github.com/LocalCrag/LocalCragApp/issues/465)
* **history:** add line history location functionality ([#1307](https://github.com/LocalCrag/LocalCragApp/issues/1307)) ([620f68c](https://github.com/LocalCrag/LocalCragApp/commit/620f68cfa435692660de2959dc899d4b99af7076)), closes [#658](https://github.com/LocalCrag/LocalCragApp/issues/658)
* **notifications:** add option to attach a message when removing FA tag of an ascent as moderator ([#1311](https://github.com/LocalCrag/LocalCragApp/issues/1311)) ([b183906](https://github.com/LocalCrag/LocalCragApp/commit/b183906214f04684047ec40304488e8d333f6776)), closes [#1071](https://github.com/LocalCrag/LocalCragApp/issues/1071)
* **topo:** add bracket chart previews in scale editor ([#1309](https://github.com/LocalCrag/LocalCragApp/issues/1309)) ([1349154](https://github.com/LocalCrag/LocalCragApp/commit/1349154383a6c22990f3e5fba2daee450d34f40a)), closes [#597](https://github.com/LocalCrag/LocalCragApp/issues/597)

## [1.62.1](https://github.com/LocalCrag/LocalCragApp/compare/v1.62.0...v1.62.1) (2026-10-14)


### Bug Fixes

* **helm:** fix backup cronjob trying to create buckets ([#1306](https://github.com/LocalCrag/LocalCragApp/issues/1306)) ([d16d78a](https://github.com/LocalCrag/LocalCragApp/commit/d16d78a328e390dbfb0961c191f75363b9459ed0))

# [1.62.0](https://github.com/LocalCrag/LocalCragApp/compare/v1.61.0...v1.62.0) (2026-10-14)


### Features

* **helm:** update backup cronjob to sync files with rclone ([#1305](https://github.com/LocalCrag/LocalCragApp/issues/1305)) ([62e9ef5](https://github.com/LocalCrag/LocalCragApp/commit/62e9ef5cee655180f7552d457c275f745355cecb))

# [1.61.0](https://github.com/LocalCrag/LocalCragApp/compare/v1.60.0...v1.61.0) (2026-10-12)


### Features

* **core:** show toast notifications of all types also on small viewports ([#1300](https://github.com/LocalCrag/LocalCragApp/issues/1300)) ([94f55c8](https://github.com/LocalCrag/LocalCragApp/commit/94f55c85f77c29ac3dc237b3800615c6faa2c6f5))
* **gallery:** add masonry layout to gallery ([#1301](https://github.com/LocalCrag/LocalCragApp/issues/1301)) ([03bf103](https://github.com/LocalCrag/LocalCragApp/commit/03bf103b5b625e7a2720c90fdcda43e2afeed078)), closes [#495](https://github.com/LocalCrag/LocalCragApp/issues/495)
* **gallery:** enhance image management with removal notifications ([#1303](https://github.com/LocalCrag/LocalCragApp/issues/1303)) ([5302242](https://github.com/LocalCrag/LocalCragApp/commit/5302242abe4d1e8b261bfd050aee8076fbd67e2b)), closes [#497](https://github.com/LocalCrag/LocalCragApp/issues/497)
* **gallery:** galleries can now be browsed in fullscreen mode ([#1302](https://github.com/LocalCrag/LocalCragApp/issues/1302)) ([0fa02de](https://github.com/LocalCrag/LocalCragApp/commit/0fa02de4a034846d6ea9b1d0c85116649086b4e9)), closes [#504](https://github.com/LocalCrag/LocalCragApp/issues/504)
* **topo:** implement full-size topo image preview ([#1304](https://github.com/LocalCrag/LocalCragApp/issues/1304)) ([2ab52bb](https://github.com/LocalCrag/LocalCragApp/commit/2ab52bb64a372fe09dd6df42b827cda04abfb3f9)), closes [#164](https://github.com/LocalCrag/LocalCragApp/issues/164)

# [1.60.0](https://github.com/LocalCrag/LocalCragApp/compare/v1.59.0...v1.60.0) (2026-10-10)


### Features

* **s3:** add Content-MD5 header to DeleteObjects requests ([#1299](https://github.com/LocalCrag/LocalCragApp/issues/1299)) ([7d85f8c](https://github.com/LocalCrag/LocalCragApp/commit/7d85f8c56c7b7c9ac2eed261d602bae332b2f56d))

# [1.59.0](https://github.com/LocalCrag/LocalCragApp/compare/v1.58.0...v1.59.0) (2026-10-10)


### Bug Fixes

* **ascents:** update sorting logic for hardest ascents to prioritize newest ascent date ([#1295](https://github.com/LocalCrag/LocalCragApp/issues/1295)) ([2ecb312](https://github.com/LocalCrag/LocalCragApp/commit/2ecb312a7295e8d8e2d10eb51a5dee2f8c9d5bcb)), closes [#1293](https://github.com/LocalCrag/LocalCragApp/issues/1293)


### Features

* **account:** add privacy settings ([#1298](https://github.com/LocalCrag/LocalCragApp/issues/1298)) ([fae3e74](https://github.com/LocalCrag/LocalCragApp/commit/fae3e747ccc1a6194962d22eda3cb35e0f382389)), closes [#411](https://github.com/LocalCrag/LocalCragApp/issues/411)
* **files:** delete stored images when file rows become unused ([#1294](https://github.com/LocalCrag/LocalCragApp/issues/1294)) ([7bbbf09](https://github.com/LocalCrag/LocalCragApp/commit/7bbbf095c120e8bc07148dff394474bf09e6ba7f)), closes [#103](https://github.com/LocalCrag/LocalCragApp/issues/103)
* **topo:** add topo statistics pages ([#1297](https://github.com/LocalCrag/LocalCragApp/issues/1297)) ([07522ff](https://github.com/LocalCrag/LocalCragApp/commit/07522ff6acfe7d5fb8362e350247c9b1e8dc69c4)), closes [#1161](https://github.com/LocalCrag/LocalCragApp/issues/1161)
* **topo:** make it possible to attach an assumed grade grange to projects ([#1296](https://github.com/LocalCrag/LocalCragApp/issues/1296)) ([093d756](https://github.com/LocalCrag/LocalCragApp/commit/093d7560ce1e1de3548aa4c85d06bec26883ff57)), closes [#433](https://github.com/LocalCrag/LocalCragApp/issues/433)

# [1.58.0](https://github.com/LocalCrag/LocalCragApp/compare/v1.57.1...v1.58.0) (2026-09-22)


### Features

* **helm:** allow uninstalling the minio subchart ([#1292](https://github.com/LocalCrag/LocalCragApp/issues/1292)) ([3e72a7f](https://github.com/LocalCrag/LocalCragApp/commit/3e72a7f877ad66d88b9948a6b646309e27fa3760))

## [1.57.1](https://github.com/LocalCrag/LocalCragApp/compare/v1.57.0...v1.57.1) (2026-09-16)


### Bug Fixes

* **helm:** remove unauthenticated seaweedfs filer ui ([#1291](https://github.com/LocalCrag/LocalCragApp/issues/1291)) ([4fbbbd2](https://github.com/LocalCrag/LocalCragApp/commit/4fbbbd2703b7b4438b9c86684366fa3eef67881d))

# [1.57.0](https://github.com/LocalCrag/LocalCragApp/compare/v1.56.0...v1.57.0) (2026-09-16)


### Upgrade notes

MinIO has been discontinued. SeaweedFS now runs alongside it in the Helm chart
and the Docker Compose setup, and CI uses SeaweedFS exclusively. Existing
deployments keep MinIO and their data until they copy objects across and switch
backends explicitly.


### Features

* **account:** show user role tag in account settings page ([#1287](https://github.com/LocalCrag/LocalCragApp/issues/1287)) ([1e1a633](https://github.com/LocalCrag/LocalCragApp/commit/1e1a63349aea79084697a657b45611c70acd805f)), closes [#742](https://github.com/LocalCrag/LocalCragApp/issues/742)
* **helm:** switch from minio to seaweedfs ([#1290](https://github.com/LocalCrag/LocalCragApp/issues/1290)) ([ce10887](https://github.com/LocalCrag/LocalCragApp/commit/ce10887c7b7518a42ff1bb0d2a8d2b67ef50c3a5)), closes [#1288](https://github.com/LocalCrag/LocalCragApp/issues/1288)
* **notifications:** add link in mail footer to unsubscribe notification mails ([#1285](https://github.com/LocalCrag/LocalCragApp/issues/1285)) ([99c2513](https://github.com/LocalCrag/LocalCragApp/commit/99c2513b2ac0935a9d79987a5f2fed851ffb5513)), closes [#1124](https://github.com/LocalCrag/LocalCragApp/issues/1124)
* **topo:** allow drawing taboo areas ([#1286](https://github.com/LocalCrag/LocalCragApp/issues/1286)) ([b4f7b9e](https://github.com/LocalCrag/LocalCragApp/commit/b4f7b9e3b90504d3d4141f7cb839c099ede6d540)), closes [#73](https://github.com/LocalCrag/LocalCragApp/issues/73)

# [1.56.0](https://github.com/LocalCrag/LocalCragApp/compare/v1.55.0...v1.56.0) (2026-09-08)


### Features

* **users:** redesign user table ([#1282](https://github.com/LocalCrag/LocalCragApp/issues/1282)) ([a57831d](https://github.com/LocalCrag/LocalCragApp/commit/a57831d2231e2330539a850bf47caf12d53447a5)), closes [#494](https://github.com/LocalCrag/LocalCragApp/issues/494)

# [1.55.0](https://github.com/LocalCrag/LocalCragApp/compare/v1.54.0...v1.55.0) (2026-09-08)


### Bug Fixes

* **topo:** fix an issue where scrolling didn't work on topo images on touch devices ([#1280](https://github.com/LocalCrag/LocalCragApp/issues/1280)) ([a522c01](https://github.com/LocalCrag/LocalCragApp/commit/a522c0122a551d135e8bf79dca57fe6828965ff3)), closes [#1275](https://github.com/LocalCrag/LocalCragApp/issues/1275)


### Features

* **notifications:** allow admins to create custom notifications ([#1279](https://github.com/LocalCrag/LocalCragApp/issues/1279)) ([9d65027](https://github.com/LocalCrag/LocalCragApp/commit/9d650273b8390e2a27b47c673fb9305b3cd889f1)), closes [#1061](https://github.com/LocalCrag/LocalCragApp/issues/1061)
* **topo:** make topo image sticky ([#1278](https://github.com/LocalCrag/LocalCragApp/issues/1278)) ([bf568d1](https://github.com/LocalCrag/LocalCragApp/commit/bf568d1fc43f452a5575483da9583aee54099e3d)), closes [#1277](https://github.com/LocalCrag/LocalCragApp/issues/1277)

# [1.54.0](https://github.com/LocalCrag/LocalCragApp/compare/v1.53.0...v1.54.0) (2026-09-02)


### Bug Fixes

* **rock-explorer:** add missing comment link in rock explorer comment mail ([de9baa7](https://github.com/LocalCrag/LocalCragApp/commit/de9baa72f558190f185f30466df59117a3b983ce))


### Features

* **ascents:** add possibility to comment on ascents ([#1272](https://github.com/LocalCrag/LocalCragApp/issues/1272)) ([2f608ed](https://github.com/LocalCrag/LocalCragApp/commit/2f608ed649adbcc8c8154bca9f1129c0816ee1c6)), closes [#894](https://github.com/LocalCrag/LocalCragApp/issues/894)
* **core:** add page title loading skeleton ([#1269](https://github.com/LocalCrag/LocalCragApp/issues/1269)) ([1a7852a](https://github.com/LocalCrag/LocalCragApp/commit/1a7852a995cecbc0773bcda740f1eb80cbf08ecd)), closes [#1220](https://github.com/LocalCrag/LocalCragApp/issues/1220)
* **core:** allow admins to create app level alerts ([#1274](https://github.com/LocalCrag/LocalCragApp/issues/1274)) ([74763d6](https://github.com/LocalCrag/LocalCragApp/commit/74763d64c1674f66458a5e872375ae0180e6a3f4)), closes [#1192](https://github.com/LocalCrag/LocalCragApp/issues/1192)
* **core:** replace JWT with session cookies ([#1270](https://github.com/LocalCrag/LocalCragApp/issues/1270)) ([c9f4997](https://github.com/LocalCrag/LocalCragApp/commit/c9f49975653e6d7dc037847f45f8710eca9bc0a5)), closes [#1215](https://github.com/LocalCrag/LocalCragApp/issues/1215)
* **rock-explorer:** add feature panel misc tab element count in chip ([#1264](https://github.com/LocalCrag/LocalCragApp/issues/1264)) ([c261f98](https://github.com/LocalCrag/LocalCragApp/commit/c261f9884a56cfe9a3a54f02ef17b62a80641110)), closes [#1254](https://github.com/LocalCrag/LocalCragApp/issues/1254)
* **rock-explorer:** add geocoding location search ([#1265](https://github.com/LocalCrag/LocalCragApp/issues/1265)) ([49dfcf6](https://github.com/LocalCrag/LocalCragApp/commit/49dfcf6706c1c47f40125675597ae44e68c5b63b)), closes [#1244](https://github.com/LocalCrag/LocalCragApp/issues/1244)
* **rock-explorer:** add list view of features ([#1267](https://github.com/LocalCrag/LocalCragApp/issues/1267)) ([123fd72](https://github.com/LocalCrag/LocalCragApp/commit/123fd72a1f921c99ffa927f668a25c814365fd07)), closes [#1255](https://github.com/LocalCrag/LocalCragApp/issues/1255)
* **rock-explorer:** add rock explorer feature creator filter ([#1266](https://github.com/LocalCrag/LocalCragApp/issues/1266)) ([57b2e7b](https://github.com/LocalCrag/LocalCragApp/commit/57b2e7bd135b412058816c8bd49d659ac8866434)), closes [#1253](https://github.com/LocalCrag/LocalCragApp/issues/1253)
* **rock-explorer:** added coordinate search and coordinate picker ([#1263](https://github.com/LocalCrag/LocalCragApp/issues/1263)) ([931c7d3](https://github.com/LocalCrag/LocalCragApp/commit/931c7d309be22aecf091a70f36ee1edc0701c736)), closes [#1251](https://github.com/LocalCrag/LocalCragApp/issues/1251)
* **topo:** add setting to configure if closed projects exist ([#1271](https://github.com/LocalCrag/LocalCragApp/issues/1271)) ([6336945](https://github.com/LocalCrag/LocalCragApp/commit/633694591d06b2bc06b0620f18c41708341f7b24)), closes [#1146](https://github.com/LocalCrag/LocalCragApp/issues/1146)
* **topo:** line path editor overhaul ([#1273](https://github.com/LocalCrag/LocalCragApp/issues/1273)) ([18097f2](https://github.com/LocalCrag/LocalCragApp/commit/18097f2e4e5795552b80ef27b4048bf6d2d7ecdb)), closes [#790](https://github.com/LocalCrag/LocalCragApp/issues/790)

# [1.53.0](https://github.com/LocalCrag/LocalCragApp/compare/v1.52.1...v1.53.0) (2026-08-20)


### Features

* **rock-explorer:** add support for vector layers ([#1262](https://github.com/LocalCrag/LocalCragApp/issues/1262)) ([28aa5e8](https://github.com/LocalCrag/LocalCragApp/commit/28aa5e8a72fbd868f6eedc9975b4e34c93772dad))
* **rock-explorer:** option to configure base layers with custom providers (map tiler tie removed) ([#1261](https://github.com/LocalCrag/LocalCragApp/issues/1261)) ([36bb382](https://github.com/LocalCrag/LocalCragApp/commit/36bb382375ee892d7929a6ce0bb9b67e787dcfa0))

## [1.52.1](https://github.com/LocalCrag/LocalCragApp/compare/v1.52.0...v1.52.1) (2026-08-11)


### Bug Fixes

* **rock-explorer:** fix map crash on small devices ([#1260](https://github.com/LocalCrag/LocalCragApp/issues/1260)) ([8a79813](https://github.com/LocalCrag/LocalCragApp/commit/8a79813f7ca7b9e105db9479528e5713001b7d57))

# [1.52.0](https://github.com/LocalCrag/LocalCragApp/compare/v1.51.0...v1.52.0) (2026-08-10)


### Bug Fixes

* **gallery:** explude rock explorer images from region gallery ([#1249](https://github.com/LocalCrag/LocalCragApp/issues/1249)) ([d87025e](https://github.com/LocalCrag/LocalCragApp/commit/d87025ec4a6c69b76c2c87ac42c95e91887c931c)), closes [#1246](https://github.com/LocalCrag/LocalCragApp/issues/1246)


### Features

* **rock-explorer:** add possibility to add custom map overlay layers ([#1259](https://github.com/LocalCrag/LocalCragApp/issues/1259)) ([bf1ba9a](https://github.com/LocalCrag/LocalCragApp/commit/bf1ba9a377bb011573aa9d8b98f4363698ba5b54)), closes [#1258](https://github.com/LocalCrag/LocalCragApp/issues/1258)
* **rock-explorer:** rock explorer features are now searchable ([#1250](https://github.com/LocalCrag/LocalCragApp/issues/1250)) ([a1659e2](https://github.com/LocalCrag/LocalCragApp/commit/a1659e2a0a2301df20f14af33f24bc07c719dd0e)), closes [#1247](https://github.com/LocalCrag/LocalCragApp/issues/1247)

# [1.51.0](https://github.com/LocalCrag/LocalCragApp/compare/v1.50.0...v1.51.0) (2026-08-08)


### Features

* **rock-explorer:** focus on feature after clicking on it ([#1248](https://github.com/LocalCrag/LocalCragApp/issues/1248)) ([d3c0bb7](https://github.com/LocalCrag/LocalCragApp/commit/d3c0bb7a2e9d218b37452d78c92574121ad9b0a5)), closes [#1245](https://github.com/LocalCrag/LocalCragApp/issues/1245)
* **rock-explorer:** live tracking ([#1243](https://github.com/LocalCrag/LocalCragApp/issues/1243)) ([d286d6f](https://github.com/LocalCrag/LocalCragApp/commit/d286d6fc87d3283a2de9dbf6fcb7276de3359c3f)), closes [#1228](https://github.com/LocalCrag/LocalCragApp/issues/1228)
* **rock-explorer:** update unexplored potential to graded variants ([4b87d65](https://github.com/LocalCrag/LocalCragApp/commit/4b87d656af3df1dfa54c87f5033d1fba3d542e50))

# [1.50.0](https://github.com/LocalCrag/LocalCragApp/compare/v1.49.0...v1.50.0) (2026-08-04)


### Bug Fixes

* **core:** fix issue where emails have been sent in the wrong language ([5aa99a2](https://github.com/LocalCrag/LocalCragApp/commit/5aa99a2b7fe2815b0dab249de3482cc093cb8c70))


### Features

* **rock-explorer:** add option to share features via URL ([#1240](https://github.com/LocalCrag/LocalCragApp/issues/1240)) ([ad45320](https://github.com/LocalCrag/LocalCragApp/commit/ad453206760362286bbf5d325759d48f77e8c8ac)), closes [#1227](https://github.com/LocalCrag/LocalCragApp/issues/1227)
* **rock-explorer:** cluster image markers if they are very near each other ([#1241](https://github.com/LocalCrag/LocalCragApp/issues/1241)) ([163b186](https://github.com/LocalCrag/LocalCragApp/commit/163b186a1306c5f2d72c417ce47b125f7174e65e)), closes [#1229](https://github.com/LocalCrag/LocalCragApp/issues/1229)

# [1.49.0](https://github.com/LocalCrag/LocalCragApp/compare/v1.48.4...v1.49.0) (2026-08-04)


### Bug Fixes

* **core:** fix hero scroll position to prevent gap with active top level alert ([#1239](https://github.com/LocalCrag/LocalCragApp/issues/1239)) ([f2e148a](https://github.com/LocalCrag/LocalCragApp/commit/f2e148ae37d28a8410fe0c8b11c1172b7662412c)), closes [#1225](https://github.com/LocalCrag/LocalCragApp/issues/1225)
* **core:** fix issue where menu could not be scrolled on mobile on overflow ([#1235](https://github.com/LocalCrag/LocalCragApp/issues/1235)) ([acd8484](https://github.com/LocalCrag/LocalCragApp/commit/acd8484a6edcede32602b83b49b4c73dadaa226a)), closes [#1218](https://github.com/LocalCrag/LocalCragApp/issues/1218)
* **topo:** fix issue where comment count in tabs didn't include replies ([#1237](https://github.com/LocalCrag/LocalCragApp/issues/1237)) ([fef0560](https://github.com/LocalCrag/LocalCragApp/commit/fef0560c9c1905c9cca3e4a7d59ce4cf800444df)), closes [#1223](https://github.com/LocalCrag/LocalCragApp/issues/1223)
* **topo:** hide ascent count chip in line list if line has no ascents ([#1238](https://github.com/LocalCrag/LocalCragApp/issues/1238)) ([1da430b](https://github.com/LocalCrag/LocalCragApp/commit/1da430bc2bdc4a93f4f2475be6f7cd46401f04b7)), closes [#1226](https://github.com/LocalCrag/LocalCragApp/issues/1226)


### Features

* **menu:** make search dialog closable via keyboard ([#1236](https://github.com/LocalCrag/LocalCragApp/issues/1236)) ([a75759a](https://github.com/LocalCrag/LocalCragApp/commit/a75759a67f98332b026646d85e489cafffab17df)), closes [#1219](https://github.com/LocalCrag/LocalCragApp/issues/1219)

## [1.48.4](https://github.com/LocalCrag/LocalCragApp/compare/v1.48.3...v1.48.4) (2026-08-03)


### Bug Fixes

* **core:** fix backup helm chart path issue ([#1234](https://github.com/LocalCrag/LocalCragApp/issues/1234)) ([530e089](https://github.com/LocalCrag/LocalCragApp/commit/530e089884ed0fe96db3407867f9ffb94afa5bcf))

## [1.48.3](https://github.com/LocalCrag/LocalCragApp/compare/v1.48.2...v1.48.3) (2026-08-02)


### Bug Fixes

* **core:** fix backup helm chart path issue ([#1233](https://github.com/LocalCrag/LocalCragApp/issues/1233)) ([fe2c96e](https://github.com/LocalCrag/LocalCragApp/commit/fe2c96e902339340eac46531bc797da557d3d080))

## [1.48.2](https://github.com/LocalCrag/LocalCragApp/compare/v1.48.1...v1.48.2) (2026-08-02)


### Bug Fixes

* **core:** fix heml chart backup script ([#1232](https://github.com/LocalCrag/LocalCragApp/issues/1232)) ([fd4af0e](https://github.com/LocalCrag/LocalCragApp/commit/fd4af0e556714cda1e7482254bc34ab8915a6e9a))

## [1.48.1](https://github.com/LocalCrag/LocalCragApp/compare/v1.48.0...v1.48.1) (2026-08-02)


### Bug Fixes

* **core:** fix parsing server side utc datetimes in correct timezone ([#1231](https://github.com/LocalCrag/LocalCragApp/issues/1231)) ([d4d4f15](https://github.com/LocalCrag/LocalCragApp/commit/d4d4f156660057fb1c10a1fd0a2c2019c9d8c1c8)), closes [#1230](https://github.com/LocalCrag/LocalCragApp/issues/1230)

# [1.48.0](https://github.com/LocalCrag/LocalCragApp/compare/v1.47.0...v1.48.0) (2026-08-02)


### Features

* **ascents:** add logbook filters ([#1210](https://github.com/LocalCrag/LocalCragApp/issues/1210)) ([df6049f](https://github.com/LocalCrag/LocalCragApp/commit/df6049f6dced6c2500eea0e261e8f52e96db9316)), closes [#430](https://github.com/LocalCrag/LocalCragApp/issues/430)
* rock explorer ([#1221](https://github.com/LocalCrag/LocalCragApp/issues/1221)) ([b84da3f](https://github.com/LocalCrag/LocalCragApp/commit/b84da3fb214f3f6e23f47434671e71efb37e8d94))
* **topo:** add bolter field for lines ([#1213](https://github.com/LocalCrag/LocalCragApp/issues/1213)) ([03049a3](https://github.com/LocalCrag/LocalCragApp/commit/03049a3caa2badac3a80b34a7e85424e161a2855)), closes [#1135](https://github.com/LocalCrag/LocalCragApp/issues/1135)
* **topo:** add drying behaviour after rain as new line property ([#1211](https://github.com/LocalCrag/LocalCragApp/issues/1211)) ([b57e4e8](https://github.com/LocalCrag/LocalCragApp/commit/b57e4e8c598046f1bbda740c6de9b188e3e24884)), closes [#564](https://github.com/LocalCrag/LocalCragApp/issues/564)
* **topo:** add warning alerts if a topo entity with an already existing name is created ([#1209](https://github.com/LocalCrag/LocalCragApp/issues/1209)) ([f25862d](https://github.com/LocalCrag/LocalCragApp/commit/f25862d6404e7b76ad6b4a3aafd2205f66609057)), closes [#29](https://github.com/LocalCrag/LocalCragApp/issues/29)
* **topo:** if FA ascent exists, it is used for displaying fa info in line detail ([#1208](https://github.com/LocalCrag/LocalCragApp/issues/1208)) ([5ac1df7](https://github.com/LocalCrag/LocalCragApp/commit/5ac1df75f1ed3793192842f5deccd543400f53aa)), closes [#58](https://github.com/LocalCrag/LocalCragApp/issues/58)
* **topo:** leveled grade distribution chips are now clickable and pre-filter the line list ([#1214](https://github.com/LocalCrag/LocalCragApp/issues/1214)) ([dc04684](https://github.com/LocalCrag/LocalCragApp/commit/dc04684dd7c891a11be8e2d2386ec57aba0d4183)), closes [#876](https://github.com/LocalCrag/LocalCragApp/issues/876)
* **topo:** spots with rules can display an additional alert to get users to read those rules ([#1216](https://github.com/LocalCrag/LocalCragApp/issues/1216)) ([5afd8a9](https://github.com/LocalCrag/LocalCragApp/commit/5afd8a9b646bf5000c530596b87a1041c4624e55)), closes [#256](https://github.com/LocalCrag/LocalCragApp/issues/256)

# [1.47.0](https://github.com/LocalCrag/LocalCragApp/compare/v1.46.0...v1.47.0) (2026-07-21)


### Features

* **core:** configure client and server Sentry via env vars ([#1207](https://github.com/LocalCrag/LocalCragApp/issues/1207)) ([1709803](https://github.com/LocalCrag/LocalCragApp/commit/170980303b2c32e707275103899536f8d2b49366)), closes [#586](https://github.com/LocalCrag/LocalCragApp/issues/586)
* **rankings:** change rankings to competition rankings with shared ranks on ties ([#1205](https://github.com/LocalCrag/LocalCragApp/issues/1205)) ([197f6b6](https://github.com/LocalCrag/LocalCragApp/commit/197f6b610f15ba0daef644580ac72374a278f1c1)), closes [#1173](https://github.com/LocalCrag/LocalCragApp/issues/1173)

# [1.46.0](https://github.com/LocalCrag/LocalCragApp/compare/v1.45.0...v1.46.0) (2026-07-17)


### Features

* **core:** add ascent info popovers for sidebar ([#1199](https://github.com/LocalCrag/LocalCragApp/issues/1199)) ([74b413f](https://github.com/LocalCrag/LocalCragApp/commit/74b413fd23d53de3ae4c96914b6c9abad5592298)), closes [#1186](https://github.com/LocalCrag/LocalCragApp/issues/1186)
* **topo:** add comment counts to lines in list and topo image views ([#1198](https://github.com/LocalCrag/LocalCragApp/issues/1198)) ([2c8d5c9](https://github.com/LocalCrag/LocalCragApp/commit/2c8d5c9821945f21990cf4889333ff71c72df02a)), closes [#1197](https://github.com/LocalCrag/LocalCragApp/issues/1197)
* **topo:** add counts of ascents, gallery images, comments etc. in tabs ([#1196](https://github.com/LocalCrag/LocalCragApp/issues/1196)) ([f62cb64](https://github.com/LocalCrag/LocalCragApp/commit/f62cb6474c20989e9f803a999e18dfccaab86ee3)), closes [#1065](https://github.com/LocalCrag/LocalCragApp/issues/1065)
* **topo:** add topo hierarchy breadcrumbs in line list ([#1200](https://github.com/LocalCrag/LocalCragApp/issues/1200)) ([e954095](https://github.com/LocalCrag/LocalCragApp/commit/e954095d7b333d07c42e58a433d7ede76fc7e0d8)), closes [#1129](https://github.com/LocalCrag/LocalCragApp/issues/1129)

# [1.45.0](https://github.com/LocalCrag/LocalCragApp/compare/v1.44.0...v1.45.0) (2026-07-17)


### Bug Fixes

* **comment:** correct author comparison logic in ellipsis menu ([#1188](https://github.com/LocalCrag/LocalCragApp/issues/1188)) ([09e2118](https://github.com/LocalCrag/LocalCragApp/commit/09e2118305c7055cee1eb2f1f75a126fd77d7ae7)), closes [#1180](https://github.com/LocalCrag/LocalCragApp/issues/1180)
* **core:** fix exception handling for failed http requests to the server ([#1195](https://github.com/LocalCrag/LocalCragApp/issues/1195)) ([b7604ff](https://github.com/LocalCrag/LocalCragApp/commit/b7604ff1531fe28987e252f05d89e88d5f5f8f1f))
* **core:** fix menu pages not setting browser tab titles ([#1187](https://github.com/LocalCrag/LocalCragApp/issues/1187)) ([610b83b](https://github.com/LocalCrag/LocalCragApp/commit/610b83b48d55461c44e0d9abd206be67f5b92bbf)), closes [#1181](https://github.com/LocalCrag/LocalCragApp/issues/1181)
* **core:** improve favicon handling in CoreComponent ([#1189](https://github.com/LocalCrag/LocalCragApp/issues/1189)) ([c3584c3](https://github.com/LocalCrag/LocalCragApp/commit/c3584c35408578830848f45b790fc136fad3ef58)), closes [#1177](https://github.com/LocalCrag/LocalCragApp/issues/1177)
* **maps:** fix timing issue where map tried to render but user already navigated away ([#1190](https://github.com/LocalCrag/LocalCragApp/issues/1190)) ([11a557c](https://github.com/LocalCrag/LocalCragApp/commit/11a557c42b98864c5dabb97520e71754b132a42f)), closes [#1179](https://github.com/LocalCrag/LocalCragApp/issues/1179)
* **notifications:** prevent multiple notification mails being sent in multi worker environments ([#1194](https://github.com/LocalCrag/LocalCragApp/issues/1194)) ([61c9fc6](https://github.com/LocalCrag/LocalCragApp/commit/61c9fc66ce13fac1787939d643a807dc60286ad0)), closes [#1191](https://github.com/LocalCrag/LocalCragApp/issues/1191)


### Features

* **core:** implement offline alert component and fix Sentry connectivity handling ([#1193](https://github.com/LocalCrag/LocalCragApp/issues/1193)) ([76a8d1e](https://github.com/LocalCrag/LocalCragApp/commit/76a8d1e642db796341c7f59e42cf69997cb05263)), closes [#1178](https://github.com/LocalCrag/LocalCragApp/issues/1178)

# [1.44.0](https://github.com/LocalCrag/LocalCragApp/compare/v1.43.0...v1.44.0) (2026-07-14)


### Bug Fixes

* **core:** add missing length validation ([#1162](https://github.com/LocalCrag/LocalCragApp/issues/1162)) ([d56c7d0](https://github.com/LocalCrag/LocalCragApp/commit/d56c7d005eed20e00ccc3b3017449389746ea8ee))
* **topo:** fix issue where ascent and todo lists were loading the first page twice ([#1175](https://github.com/LocalCrag/LocalCragApp/issues/1175)) ([c005f9d](https://github.com/LocalCrag/LocalCragApp/commit/c005f9d6112df0e00c29e99fce17095c48a86ee1))


### Features

* **core:** add dark mode ([#1174](https://github.com/LocalCrag/LocalCragApp/issues/1174)) ([e29a413](https://github.com/LocalCrag/LocalCragApp/commit/e29a413f04e2494c1b3d2816b01e5b2321f9e185)), closes [#159](https://github.com/LocalCrag/LocalCragApp/issues/159)
* **core:** add french language ([#1151](https://github.com/LocalCrag/LocalCragApp/issues/1151)) ([706a2f6](https://github.com/LocalCrag/LocalCragApp/commit/706a2f684f300e1ebfa35f976eaaf7421551e285)), closes [#992](https://github.com/LocalCrag/LocalCragApp/issues/992)
* **topo:** show proposed grade in line detail if user grade is active ([#1139](https://github.com/LocalCrag/LocalCragApp/issues/1139)) ([79c57df](https://github.com/LocalCrag/LocalCragApp/commit/79c57df88abc0ad26ef166533ff18b0cb867f1d2))

# [1.43.0](https://github.com/LocalCrag/LocalCragApp/compare/v1.42.0...v1.43.0) (2026-06-21)


### Bug Fixes

* **core:** fix vertical avatar position in header ([#1140](https://github.com/LocalCrag/LocalCragApp/issues/1140)) ([7843c48](https://github.com/LocalCrag/LocalCragApp/commit/7843c481f2c395ffcbfc17074f3cc1ad6ff93891)), closes [#1134](https://github.com/LocalCrag/LocalCragApp/issues/1134)
* **core:** nested topo menu does no longer glitch on small viewports ([#1144](https://github.com/LocalCrag/LocalCragApp/issues/1144)) ([77cc7b1](https://github.com/LocalCrag/LocalCragApp/commit/77cc7b1ba27d04fb45dc41cd3080e47467b0215b)), closes [#635](https://github.com/LocalCrag/LocalCragApp/issues/635)
* **core:** rework scale UI to make it work on mobile screens ([#1145](https://github.com/LocalCrag/LocalCragApp/issues/1145)) ([8e2542e](https://github.com/LocalCrag/LocalCragApp/commit/8e2542e8b54bcb2b08981154d96533c717edc80e)), closes [#580](https://github.com/LocalCrag/LocalCragApp/issues/580)
* **gallery:** add back accidentally removed padding in line gallery images ([#1149](https://github.com/LocalCrag/LocalCragApp/issues/1149)) ([a4ded17](https://github.com/LocalCrag/LocalCragApp/commit/a4ded177279645fdf6d5825081cf81e56df7fd2e)), closes [#1147](https://github.com/LocalCrag/LocalCragApp/issues/1147)
* **reactions:** reaction bar hover overlay no longer blocks pointer events ([#1142](https://github.com/LocalCrag/LocalCragApp/issues/1142)) ([2a7dd28](https://github.com/LocalCrag/LocalCragApp/commit/2a7dd284e89ae46a34a8ba3637ac233d48b6fd16)), closes [#1125](https://github.com/LocalCrag/LocalCragApp/issues/1125)
* **scales:** fix single grade bracket label display and remove bracket restrictions ([#1148](https://github.com/LocalCrag/LocalCragApp/issues/1148)) ([7c0bce0](https://github.com/LocalCrag/LocalCragApp/commit/7c0bce0d313b4402f2c4e358fa5ec201bc8641fd)), closes [#567](https://github.com/LocalCrag/LocalCragApp/issues/567)
* **tasks:** uploaded images in task descriptions are now displayed ([#1143](https://github.com/LocalCrag/LocalCragApp/issues/1143)) ([9a0e71f](https://github.com/LocalCrag/LocalCragApp/commit/9a0e71f7323fac2056b03397fefe8c5265306906)), closes [#1132](https://github.com/LocalCrag/LocalCragApp/issues/1132)
* **topo:** add missing archive confirmation dialogs ([#1150](https://github.com/LocalCrag/LocalCragApp/issues/1150)) ([183f8ff](https://github.com/LocalCrag/LocalCragApp/commit/183f8ffba2705ba0a85740a8c2440876d0c78b7d)), closes [#655](https://github.com/LocalCrag/LocalCragApp/issues/655)


### Features

* **topo:** implement dynamic disabling of FA inputs based on grade value ([#1141](https://github.com/LocalCrag/LocalCragApp/issues/1141)) ([8a4a169](https://github.com/LocalCrag/LocalCragApp/commit/8a4a169d677c66ceb0412ae6110b4fa61ab68149)), closes [#1128](https://github.com/LocalCrag/LocalCragApp/issues/1128)

# [1.42.0](https://github.com/LocalCrag/LocalCragApp/compare/v1.41.0...v1.42.0) (2026-06-16)


### Features

* **topo:** allow scheduled area closures ([#1133](https://github.com/LocalCrag/LocalCragApp/issues/1133)) ([e5e4a14](https://github.com/LocalCrag/LocalCragApp/commit/e5e4a140d767f27d25ba66fb826a94bbf2d5c771))

# [1.41.0](https://github.com/LocalCrag/LocalCragApp/compare/v1.40.1...v1.41.0) (2026-06-13)


### Features

* add routesetter fields ([#1119](https://github.com/LocalCrag/LocalCragApp/issues/1119)) ([a201f5e](https://github.com/LocalCrag/LocalCragApp/commit/a201f5e5bdf66acb2518a691a2df44ebd57040cb)), closes [#1118](https://github.com/LocalCrag/LocalCragApp/issues/1118)

## [1.40.1](https://github.com/LocalCrag/LocalCragApp/compare/v1.40.0...v1.40.1) (2026-06-04)


### Bug Fixes

* **topo:** add missing crag, sector and area tiebreakers for ordering lines by topo image position ([#1123](https://github.com/LocalCrag/LocalCragApp/issues/1123)) ([edb1068](https://github.com/LocalCrag/LocalCragApp/commit/edb1068ca7da997054d520ed1ef6a092fc51824b))

# [1.40.0](https://github.com/LocalCrag/LocalCragApp/compare/v1.39.0...v1.40.0) (2026-06-04)


### Features

* **topo:** add option to order lines by topo image / block ([#1121](https://github.com/LocalCrag/LocalCragApp/issues/1121)) ([db6f344](https://github.com/LocalCrag/LocalCragApp/commit/db6f344781161e14ab0ab04819ffc8428ed51404)), closes [#383](https://github.com/LocalCrag/LocalCragApp/issues/383)
* **topo:** add option to sort lines by creation date ([#1120](https://github.com/LocalCrag/LocalCragApp/issues/1120)) ([6278e47](https://github.com/LocalCrag/LocalCragApp/commit/6278e475060f39813925603e5de9b4459e5c6ee7)), closes [#594](https://github.com/LocalCrag/LocalCragApp/issues/594)
* **topo:** new order options for crags, sectors and areas ([#1122](https://github.com/LocalCrag/LocalCragApp/issues/1122)) ([b059ea6](https://github.com/LocalCrag/LocalCragApp/commit/b059ea698ab4e91e15544847c32ce72f25c8f236)), closes [#32](https://github.com/LocalCrag/LocalCragApp/issues/32)

# [1.39.0](https://github.com/LocalCrag/LocalCragApp/compare/v1.38.2...v1.39.0) (2026-06-03)


### Features

* **account:** add possibility to preview a users avatar in gallery mode ([#1106](https://github.com/LocalCrag/LocalCragApp/issues/1106)) ([eeae87e](https://github.com/LocalCrag/LocalCragApp/commit/eeae87eb99d66c8ec186a840aa9210c2276b669b)), closes [#1099](https://github.com/LocalCrag/LocalCragApp/issues/1099)
* **ascent:** fix date selection in ascents storing wrong date ([#1117](https://github.com/LocalCrag/LocalCragApp/issues/1117)) ([d66a615](https://github.com/LocalCrag/LocalCragApp/commit/d66a61564f4a52de5ba90b8c4c245b8cdafbefd2)), closes [#1112](https://github.com/LocalCrag/LocalCragApp/issues/1112)
* **tasks:** add moderator task feature ([#1116](https://github.com/LocalCrag/LocalCragApp/issues/1116)) ([c3b89c2](https://github.com/LocalCrag/LocalCragApp/commit/c3b89c2b29b776039ed0c6405eaedf69397b00f9))

## [1.38.2](https://github.com/LocalCrag/LocalCragApp/compare/v1.38.1...v1.38.2) (2026-05-20)


### Bug Fixes

* **topo:** fix line filter translations for German language ([#1105](https://github.com/LocalCrag/LocalCragApp/issues/1105)) ([8944557](https://github.com/LocalCrag/LocalCragApp/commit/89445577db9c6234185ad0a9cea31f5478ad2f61)), closes [#1104](https://github.com/LocalCrag/LocalCragApp/issues/1104)
* **topo:** set format of first ascent based on faDate or faYear ([#1103](https://github.com/LocalCrag/LocalCragApp/issues/1103)) ([df4439b](https://github.com/LocalCrag/LocalCragApp/commit/df4439b9e0507442ce4c7e4e38c7634b44c9b539)), closes [#1100](https://github.com/LocalCrag/LocalCragApp/issues/1100)

## [1.38.1](https://github.com/LocalCrag/LocalCragApp/compare/v1.38.0...v1.38.1) (2026-05-18)


### Bug Fixes

* **topo:** enhance advanced filters dialog with slider for rating range and update translations ([#1102](https://github.com/LocalCrag/LocalCragApp/issues/1102)) ([23bb83d](https://github.com/LocalCrag/LocalCragApp/commit/23bb83dd3f40cfd4d21ab087eab27243675a5d71)), closes [#1101](https://github.com/LocalCrag/LocalCragApp/issues/1101)

# [1.38.0](https://github.com/LocalCrag/LocalCragApp/compare/v1.37.0...v1.38.0) (2026-05-18)


### Features

* **topo:** implement advanced filters dialog for line list ([#1097](https://github.com/LocalCrag/LocalCragApp/issues/1097)) ([708fc4a](https://github.com/LocalCrag/LocalCragApp/commit/708fc4a8351424998537bfcdc51b51972b27cf2b))

# [1.37.0](https://github.com/LocalCrag/LocalCragApp/compare/v1.36.0...v1.37.0) (2026-05-14)


### Bug Fixes

* **notifications:** disable read all notifications button if none are unread ([#1089](https://github.com/LocalCrag/LocalCragApp/issues/1089)) ([896f5b9](https://github.com/LocalCrag/LocalCragApp/commit/896f5b944fd6039872a4eecdb6cf03f5a3b4c16b)), closes [#1088](https://github.com/LocalCrag/LocalCragApp/issues/1088)


### Features

* **notifications:** add release note notification system ([#1090](https://github.com/LocalCrag/LocalCragApp/issues/1090)) ([63f3acc](https://github.com/LocalCrag/LocalCragApp/commit/63f3accf216b10482d235fa6d68a318d528b347e)), closes [#1062](https://github.com/LocalCrag/LocalCragApp/issues/1062)

# [1.36.0](https://github.com/LocalCrag/LocalCragApp/compare/v1.35.0...v1.36.0) (2026-05-07)


### Bug Fixes

* **account:** show topo moderation tiles only for moderator accounts but to every user ([#1076](https://github.com/LocalCrag/LocalCragApp/issues/1076)) ([57f4ec3](https://github.com/LocalCrag/LocalCragApp/commit/57f4ec37adf5397ba045ca59fa3a973cf8156db7)), closes [#1066](https://github.com/LocalCrag/LocalCragApp/issues/1066)
* **ascents:** fix ascent list refetching on scope changes ([#1087](https://github.com/LocalCrag/LocalCragApp/issues/1087)) ([c3b85d6](https://github.com/LocalCrag/LocalCragApp/commit/c3b85d66d154143635717cfbd61dd990c2ef2018)), closes [#1083](https://github.com/LocalCrag/LocalCragApp/issues/1083)
* **auth:** replace isLoggedIn selector with isModerator in area, region, and sector components ([#1085](https://github.com/LocalCrag/LocalCragApp/issues/1085)) ([c56f8e4](https://github.com/LocalCrag/LocalCragApp/commit/c56f8e4a6f1605e9e77c634219285c5b9cafeebe)), closes [#1081](https://github.com/LocalCrag/LocalCragApp/issues/1081)
* **comments:** wrap comment editor in a div for improved layout when replying ([#1086](https://github.com/LocalCrag/LocalCragApp/issues/1086)) ([ed067bc](https://github.com/LocalCrag/LocalCragApp/commit/ed067bcc64ed40aa8f63c7510ea248c3af7f9959)), closes [#1082](https://github.com/LocalCrag/LocalCragApp/issues/1082)
* **core:** update accepted file types for image uploads to use MIME types ([#1080](https://github.com/LocalCrag/LocalCragApp/issues/1080)) ([6e863da](https://github.com/LocalCrag/LocalCragApp/commit/6e863da23b181921bcf81417499376288e12fe32)), closes [#1053](https://github.com/LocalCrag/LocalCragApp/issues/1053)
* **reactions:** adjust reaction bar position for improved layout ([#1079](https://github.com/LocalCrag/LocalCragApp/issues/1079)) ([69bf9ff](https://github.com/LocalCrag/LocalCragApp/commit/69bf9ff0706ddfd34b7ff3fe423c7572d17beedf))
* **reactions:** fix reactionbar clipping on mobile devices ([#1077](https://github.com/LocalCrag/LocalCragApp/issues/1077)) ([b8a9c1b](https://github.com/LocalCrag/LocalCragApp/commit/b8a9c1b2644e8ff1d1a35593f49bd8c74e60b6ff)), closes [#1052](https://github.com/LocalCrag/LocalCragApp/issues/1052)
* **topo:** correctly place closure reason input below the closed checkbox ([#1075](https://github.com/LocalCrag/LocalCragApp/issues/1075)) ([78ac8f8](https://github.com/LocalCrag/LocalCragApp/commit/78ac8f88d4e46d0f2755b4acb4ab3ba0e36a774a))
* **reactions:** disable comment reaction bar when reply editor is open ([#1073](https://github.com/LocalCrag/LocalCragApp/issues/1073)) ([a325b9f](https://github.com/LocalCrag/LocalCragApp/commit/a325b9f6251f7aa611a78d7488ec8c0e635f33b8))


### Features

* **notifications:** add notifications detail page ([#1084](https://github.com/LocalCrag/LocalCragApp/issues/1084)) ([1395ef9](https://github.com/LocalCrag/LocalCragApp/commit/1395ef97c2ff8cdd697db850644b711f3b82b651)), closes [#1063](https://github.com/LocalCrag/LocalCragApp/issues/1063)

# [1.35.0](https://github.com/LocalCrag/LocalCragApp/compare/v1.34.0...v1.35.0) (2026-05-03)


### Bug Fixes

* **comments:** fix undefined issue when loading comments ([#1048](https://github.com/LocalCrag/LocalCragApp/issues/1048)) ([7e45e20](https://github.com/LocalCrag/LocalCragApp/commit/7e45e206987261b46fb33297f33c8da575f674af))
* **reactions:** update cursor behavior for disabled reactions and ope… ([#1049](https://github.com/LocalCrag/LocalCragApp/issues/1049)) ([012dbf7](https://github.com/LocalCrag/LocalCragApp/commit/012dbf7c62a759a85bbcfdf3f21f6ac2a86e2c69))


### Features

* **news:** authors of blog posts can be clicked to navigate to user page ([#1051](https://github.com/LocalCrag/LocalCragApp/issues/1051)) ([4fc5586](https://github.com/LocalCrag/LocalCragApp/commit/4fc5586be13ab8c6c553fe5d94416b669a033515))
* **notifications:** add notifications ([#1059](https://github.com/LocalCrag/LocalCragApp/issues/1059)) ([b67dadb](https://github.com/LocalCrag/LocalCragApp/commit/b67dadb8b549a63684bc16ec42d0d0c48c768ac8))
* **search:** recent searches are remembered and displayed in search dialog ([#1050](https://github.com/LocalCrag/LocalCragApp/issues/1050)) ([034bb89](https://github.com/LocalCrag/LocalCragApp/commit/034bb89d3eb4b585a393b6a0ea28db13364efa19))

# [1.34.0](https://github.com/LocalCrag/LocalCragApp/compare/v1.33.0...v1.34.0) (2026-04-20)


### Features

* **account:** add detailed statistics to users account pages ([#1047](https://github.com/LocalCrag/LocalCragApp/issues/1047)) ([bb977b3](https://github.com/LocalCrag/LocalCragApp/commit/bb977b30461e1238e07e4310659ecef455ad2128))

# [1.33.0](https://github.com/LocalCrag/LocalCragApp/compare/v1.32.0...v1.33.0) (2026-04-18)


### Bug Fixes

* **ascents:** fix issue where last saturday was selecting the wrong week when used on a sunday ([#1039](https://github.com/LocalCrag/LocalCragApp/issues/1039)) ([f827026](https://github.com/LocalCrag/LocalCragApp/commit/f8270262f21d9f7e0b4cc45eb16e7c8488025dbb))


### Features

* **ascents:** add possibility for moderators to remove FA tags from other users ascents ([#1040](https://github.com/LocalCrag/LocalCragApp/issues/1040)) ([4279329](https://github.com/LocalCrag/LocalCragApp/commit/42793296b5f253bfc9db6747a273a9e435a5f791))
* **comments:** add reaction functionality to comments ([#1038](https://github.com/LocalCrag/LocalCragApp/issues/1038)) ([476be6c](https://github.com/LocalCrag/LocalCragApp/commit/476be6c3a6398cbe178beb54e06206da9f52d0f1))
* **core:** add gradient style avatars for user without uploaded profile picture ([#1037](https://github.com/LocalCrag/LocalCragApp/issues/1037)) ([d38c66f](https://github.com/LocalCrag/LocalCragApp/commit/d38c66fb05e7c69867d2a21fca370475a4fe7ffd))
* **posts:** add possibility to add comments to posts ([#1041](https://github.com/LocalCrag/LocalCragApp/issues/1041)) ([fbb84a4](https://github.com/LocalCrag/LocalCragApp/commit/fbb84a42b346f38c019d3a3239223eb554094c2b))
* **reactions:** add new reaction emoji '😀' to available reactions ([#1035](https://github.com/LocalCrag/LocalCragApp/issues/1035)) ([2b4f29c](https://github.com/LocalCrag/LocalCragApp/commit/2b4f29c5736ca87b0de5e4d16989623c74a63f76))
* **scale:** add new grade "9A+" to the FB scale ([#1036](https://github.com/LocalCrag/LocalCragApp/issues/1036)) ([f6daff1](https://github.com/LocalCrag/LocalCragApp/commit/f6daff16f6594bb4f0638a52254f7498ad09ff5b))

# [1.32.0](https://github.com/LocalCrag/LocalCragApp/compare/v1.31.0...v1.32.0) (2026-04-09)


### Bug Fixes

* **ascents:** context menu is working again for ascent entries ([#1025](https://github.com/LocalCrag/LocalCragApp/issues/1025)) ([4f16b93](https://github.com/LocalCrag/LocalCragApp/commit/4f16b9390eced390e307b10ac078985b1a63fbc8))
* **core:** include avatars in non-reaction user-min payloads ([#1024](https://github.com/LocalCrag/LocalCragApp/issues/1024)) ([39962ef](https://github.com/LocalCrag/LocalCragApp/commit/39962ef8ce91d3ba258c3f19abe38eb3de717294))
* **reactions:** hide empty logged-out reaction bar and open info modal ([#1023](https://github.com/LocalCrag/LocalCragApp/issues/1023)) ([800ebfb](https://github.com/LocalCrag/LocalCragApp/commit/800ebfbf0d6ee267264a0faedc5b7aad2acdd213))


### Features

* **topo:** add option to exlude closed spots in completion statistics ([#1026](https://github.com/LocalCrag/LocalCragApp/issues/1026)) ([eac6afb](https://github.com/LocalCrag/LocalCragApp/commit/eac6afbdb3106d36584502613459140973d8afae))

# [1.31.0](https://github.com/LocalCrag/LocalCragApp/compare/v1.30.0...v1.31.0) (2026-04-08)


### Features

* **topo:** support sorting line lists by ascent count ([#1022](https://github.com/LocalCrag/LocalCragApp/issues/1022)) ([65f1046](https://github.com/LocalCrag/LocalCragApp/commit/65f1046b903e797007466e7b72ae44a2fe4b1b7f))

# [1.30.0](https://github.com/LocalCrag/LocalCragApp/compare/v1.29.0...v1.30.0) (2026-04-02)


### Features

* **ascents:** add ascent reactions ([#1012](https://github.com/LocalCrag/LocalCragApp/issues/1012)) ([ab61b5f](https://github.com/LocalCrag/LocalCragApp/commit/ab61b5ffa4084246be588b15e5fb0044f9202443))

# [1.29.0](https://github.com/LocalCrag/LocalCragApp/compare/v1.28.1...v1.29.0) (2026-03-28)


### Features

* **core:** add dutch translations ([#1010](https://github.com/LocalCrag/LocalCragApp/issues/1010)) ([dca9681](https://github.com/LocalCrag/LocalCragApp/commit/dca96817afb5ad80d412d996c0601f1869b450be))

## [1.28.1](https://github.com/LocalCrag/LocalCragApp/compare/v1.28.0...v1.28.1) (2026-03-24)


### Bug Fixes

* **topo:** fix broken line entry batch editor ([#1009](https://github.com/LocalCrag/LocalCragApp/issues/1009)) ([abff4be](https://github.com/LocalCrag/LocalCragApp/commit/abff4be0717110492b129a0e76b7043bd5fe2b7c))

# [1.28.0](https://github.com/LocalCrag/LocalCragApp/compare/v1.27.2...v1.28.0) (2026-03-24)


### Features

* **topo:** add possibility to move lines, topo images, areas and sectors to new parent objects ([#1007](https://github.com/LocalCrag/LocalCragApp/issues/1007)) ([717f9a8](https://github.com/LocalCrag/LocalCragApp/commit/717f9a8eb7a49eab2225800da2159e473ebcb756))

## [1.27.2](https://github.com/LocalCrag/LocalCragApp/compare/v1.27.1...v1.27.2) (2026-03-20)


### Bug Fixes

* **weather:** fix weather reports that didnt work because of a typo ([#1003](https://github.com/LocalCrag/LocalCragApp/issues/1003)) ([29919a2](https://github.com/LocalCrag/LocalCragApp/commit/29919a2e1cb164e6ab9be406efe63956d23ffc16))

## [1.27.1](https://github.com/LocalCrag/LocalCragApp/compare/v1.27.0...v1.27.1) (2026-03-17)


### Bug Fixes

* fix several small ui issues ([#1000](https://github.com/LocalCrag/LocalCragApp/issues/1000)) ([e74b4d4](https://github.com/LocalCrag/LocalCragApp/commit/e74b4d411248d0436fae86575bbd4c209f5be5f6))

# [1.27.0](https://github.com/LocalCrag/LocalCragApp/compare/v1.26.1...v1.27.0) (2026-03-16)


### Features

* **topo:** blocweather integration ([#984](https://github.com/LocalCrag/LocalCragApp/issues/984)) ([bcdea1a](https://github.com/LocalCrag/LocalCragApp/commit/bcdea1ae86a94da77499d35b978cc5f30c83b322))

## [1.26.1](https://github.com/LocalCrag/LocalCragApp/compare/v1.26.0...v1.26.1) (2026-03-14)


### Bug Fixes

* **core:** add missing translations ([#993](https://github.com/LocalCrag/LocalCragApp/issues/993)) ([a3ed724](https://github.com/LocalCrag/LocalCragApp/commit/a3ed724c127668cc3fb6fe87053415e0d42463fa))

# [1.26.0](https://github.com/LocalCrag/LocalCragApp/compare/v1.25.4...v1.26.0) (2026-03-14)


### Features

* **core:** allow changing app language to english and italian ([#918](https://github.com/LocalCrag/LocalCragApp/issues/918)) ([5fc3d13](https://github.com/LocalCrag/LocalCragApp/commit/5fc3d13875cf3b1f96755f592c9309a8da917776))

## [1.25.4](https://github.com/LocalCrag/LocalCragApp/compare/v1.25.3...v1.25.4) (2026-02-21)


### Bug Fixes

* **comments:** add loading skeleton for comments in correct shape ([#970](https://github.com/LocalCrag/LocalCragApp/issues/970)) ([e1fc96c](https://github.com/LocalCrag/LocalCragApp/commit/e1fc96c8b01f94abb8f9064ccd3831b58fba46c6)), closes [#919](https://github.com/LocalCrag/LocalCragApp/issues/919)
* **core:** don't render empty system group label in user menu for non moderators ([#972](https://github.com/LocalCrag/LocalCragApp/issues/972)) ([71735ef](https://github.com/LocalCrag/LocalCragApp/commit/71735ef9a1563fd182d890a22d9041a5514295f7)), closes [#904](https://github.com/LocalCrag/LocalCragApp/issues/904)
* **topo:** fix broken label of starting position select in line form ([#969](https://github.com/LocalCrag/LocalCragApp/issues/969)) ([196f327](https://github.com/LocalCrag/LocalCragApp/commit/196f327b764ff2d8ef49d9b4d8486464348fb6fd)), closes [#962](https://github.com/LocalCrag/LocalCragApp/issues/962)
* **topo:** fix incorrect rendering of user grades in line detail view ([#973](https://github.com/LocalCrag/LocalCragApp/issues/973)) ([16a0f15](https://github.com/LocalCrag/LocalCragApp/commit/16a0f156bb1471f3670fe00e7e39ffb92a6c9caf)), closes [#874](https://github.com/LocalCrag/LocalCragApp/issues/874)

## [1.25.3](https://github.com/LocalCrag/LocalCragApp/compare/v1.25.2...v1.25.3) (2026-02-09)


### Bug Fixes

* **topo:** left align topo image subtitles to fix inconsistent look when coordinates for image exist ([#955](https://github.com/LocalCrag/LocalCragApp/issues/955)) ([01cc6eb](https://github.com/LocalCrag/LocalCragApp/commit/01cc6eb195604e119568a89deabcd43bd25975e7))

## [1.25.2](https://github.com/LocalCrag/LocalCragApp/compare/v1.25.1...v1.25.2) (2026-01-26)


### Bug Fixes

* **core:** add missing package to make release pipeline work ([#930](https://github.com/LocalCrag/LocalCragApp/issues/930)) ([128dae7](https://github.com/LocalCrag/LocalCragApp/commit/128dae76d8c7b15809fc7e0b1c2e43601325c3ef))
* fix release sed command ([#931](https://github.com/LocalCrag/LocalCragApp/issues/931)) ([1a6d8b8](https://github.com/LocalCrag/LocalCragApp/commit/1a6d8b82eada83bfbc83030ce48d63a7772510de))
* update helm chart structure to work with argocd ([#929](https://github.com/LocalCrag/LocalCragApp/issues/929)) ([3d17c58](https://github.com/LocalCrag/LocalCragApp/commit/3d17c586f528edb10db2b90309dd7c30c990cb4a))

## [1.25.1](https://github.com/LocalCrag/LocalCragApp/compare/v1.25.0...v1.25.1) (2026-01-23)


### Bug Fixes

* **posts:** WYSIWYG editor file upload can now handle array responses ([#926](https://github.com/LocalCrag/LocalCragApp/issues/926)) ([b067527](https://github.com/LocalCrag/LocalCragApp/commit/b067527b52fe42d143885050e4992aaa2746a238))

# [1.25.0](https://github.com/LocalCrag/LocalCragApp/compare/v1.24.0...v1.25.0) (2025-12-06)


### Features

* **comments:** add possibility to post comments on lines, crags, etc ([#857](https://github.com/LocalCrag/LocalCragApp/issues/857)) ([89d8095](https://github.com/LocalCrag/LocalCragApp/commit/89d80953a1a14d856200d38161739d81e7686fe5))

# [1.24.0](https://github.com/LocalCrag/LocalCragApp/compare/v1.23.4...v1.24.0) (2025-10-26)


### Features

* **account:** add possibility to delete your own account ([#806](https://github.com/LocalCrag/LocalCragApp/issues/806)) ([8b6cbc5](https://github.com/LocalCrag/LocalCragApp/commit/8b6cbc57935c7049c516caf6514fa64e50cb89fb)), closes [#764](https://github.com/LocalCrag/LocalCragApp/issues/764)
* **ascents:** add option to disable logging first ascents for an instance ([#811](https://github.com/LocalCrag/LocalCragApp/issues/811)) ([3241281](https://github.com/LocalCrag/LocalCragApp/commit/3241281268ee15f6f6953c3d2c390695e2e1891c)), closes [#757](https://github.com/LocalCrag/LocalCragApp/issues/757)
* **core:** replace bg images ([#813](https://github.com/LocalCrag/LocalCragApp/issues/813)) ([9a32a8a](https://github.com/LocalCrag/LocalCragApp/commit/9a32a8a152cff1ca783c7f6dd1c2110fc4abcba8)), closes [#591](https://github.com/LocalCrag/LocalCragApp/issues/591)


### Performance Improvements

* **core:** move some dependencies to devDependencies which were falsely bundled as dependency ([#800](https://github.com/LocalCrag/LocalCragApp/issues/800)) ([c3414ea](https://github.com/LocalCrag/LocalCragApp/commit/c3414ea1322a6b91e7d7b8512f4f190abb7e22a0)), closes [#701](https://github.com/LocalCrag/LocalCragApp/issues/701)

## [1.23.4](https://github.com/LocalCrag/LocalCragApp/compare/v1.23.3...v1.23.4) (2025-10-16)


### Bug Fixes

* **ascents, topo, todos:** disable buttons and remove alert while the first page of data is loading ([#797](https://github.com/LocalCrag/LocalCragApp/issues/797)) ([8f8dc93](https://github.com/LocalCrag/LocalCragApp/commit/8f8dc93cc5698ea2907713e6ebd3c5c683ca9157))
* **core:** fix an issue where old translation files could be cached after updating the LC version ([#796](https://github.com/LocalCrag/LocalCragApp/issues/796)) ([d29ec40](https://github.com/LocalCrag/LocalCragApp/commit/d29ec4077dfd18a6bb7a8ee421c60ddd789f1d1f)), closes [#770](https://github.com/LocalCrag/LocalCragApp/issues/770)
* **core:** remove insecure config defaults and enhance config validation ([#789](https://github.com/LocalCrag/LocalCragApp/issues/789)) ([c6763ff](https://github.com/LocalCrag/LocalCragApp/commit/c6763ff4c5da33e7d1c50ef457a78b67cca2d814)), closes [#772](https://github.com/LocalCrag/LocalCragApp/issues/772)
* **core:** show info messages if data is missing instead of empty graphs etc ([#799](https://github.com/LocalCrag/LocalCragApp/issues/799)) ([fa9eba1](https://github.com/LocalCrag/LocalCragApp/commit/fa9eba1853007c0770409096732df8a411d8511f)), closes [#739](https://github.com/LocalCrag/LocalCragApp/issues/739)
* **gallery:** fix an issue where navigation was triggered by accident when submitting gallery images ([#788](https://github.com/LocalCrag/LocalCragApp/issues/788)) ([234b0f3](https://github.com/LocalCrag/LocalCragApp/commit/234b0f3dbcd82e754562c6146e41271630e72942)), closes [#686](https://github.com/LocalCrag/LocalCragApp/issues/686)
* **search:** fix elliptic avatars that should be circle shaped ([#795](https://github.com/LocalCrag/LocalCragApp/issues/795)) ([f32bb7d](https://github.com/LocalCrag/LocalCragApp/commit/f32bb7d680370f39457128d5cc96d621ee30af63)), closes [#792](https://github.com/LocalCrag/LocalCragApp/issues/792)
* **topo:** line deletion buttons in batch line editor are now danger instead of primary volor ([#787](https://github.com/LocalCrag/LocalCragApp/issues/787)) ([fb1880e](https://github.com/LocalCrag/LocalCragApp/commit/fb1880e4703ce84f07a66c020d833e9c6481c597)), closes [#767](https://github.com/LocalCrag/LocalCragApp/issues/767)

## [1.23.3](https://github.com/LocalCrag/LocalCragApp/compare/v1.23.2...v1.23.3) (2025-10-16)


### Bug Fixes

* **ascents:** fix logging ascents when providing year instead of date ([#786](https://github.com/LocalCrag/LocalCragApp/issues/786)) ([9a23b16](https://github.com/LocalCrag/LocalCragApp/commit/9a23b16711af70d5157273745737abf124ff23d8))

## [1.23.2](https://github.com/LocalCrag/LocalCragApp/compare/v1.23.1...v1.23.2) (2025-10-14)


### Bug Fixes

* **core:** add missing lambda to database default datetimes ([#785](https://github.com/LocalCrag/LocalCragApp/issues/785)) ([c35322a](https://github.com/LocalCrag/LocalCragApp/commit/c35322a52b3c643e71b8c9b43266b04dffc99a46))

## [1.23.1](https://github.com/LocalCrag/LocalCragApp/compare/v1.23.0...v1.23.1) (2025-10-12)


### Bug Fixes

* **account:** add missing count of ungraded lines to user grade distribution bar chart ([#783](https://github.com/LocalCrag/LocalCragApp/issues/783)) ([4182f66](https://github.com/LocalCrag/LocalCragApp/commit/4182f6646754dd937e7efbc510f8a411319c9164)), closes [#705](https://github.com/LocalCrag/LocalCragApp/issues/705)
* **ascents:** fix issue where avatars could be elliptic instead of circle shaped ([#784](https://github.com/LocalCrag/LocalCragApp/issues/784)) ([8b6213a](https://github.com/LocalCrag/LocalCragApp/commit/8b6213aed6b0600b60875709fb389420b7e1aeab)), closes [#684](https://github.com/LocalCrag/LocalCragApp/issues/684)
* **core:** fix user menu point being highlighted when account page is active ([#782](https://github.com/LocalCrag/LocalCragApp/issues/782)) ([ead7399](https://github.com/LocalCrag/LocalCragApp/commit/ead7399783cb81f808158b975a6518e6eb9a18cf)), closes [#738](https://github.com/LocalCrag/LocalCragApp/issues/738)
* **gallery:** fix gallery menu item links when hierarchy levels are skipped ([#781](https://github.com/LocalCrag/LocalCragApp/issues/781)) ([9efac7c](https://github.com/LocalCrag/LocalCragApp/commit/9efac7cd7d16e55d6552cb33942fdc1c2217615f)), closes [#756](https://github.com/LocalCrag/LocalCragApp/issues/756)
* **topo:** line breadcrumbs now respect hierarchy levels ([#780](https://github.com/LocalCrag/LocalCragApp/issues/780)) ([fbe87fd](https://github.com/LocalCrag/LocalCragApp/commit/fbe87fd1c987d41f9442d399d71ffd9f43c78a26)), closes [#778](https://github.com/LocalCrag/LocalCragApp/issues/778)

# [1.23.0](https://github.com/LocalCrag/LocalCragApp/compare/v1.22.1...v1.23.0) (2025-10-10)


### Bug Fixes

* **ascents:** fix issue where utc timeoffset was causing logs near midnight not to work ([#779](https://github.com/LocalCrag/LocalCragApp/issues/779)) ([5eb9775](https://github.com/LocalCrag/LocalCragApp/commit/5eb977505d1625b0e8f328d6e496048d09eeab17)), closes [#685](https://github.com/LocalCrag/LocalCragApp/issues/685)


### Features

* **gym:** archiving a topo image can conditionally also archive all attached lines ([#776](https://github.com/LocalCrag/LocalCragApp/issues/776)) ([0b755e7](https://github.com/LocalCrag/LocalCragApp/commit/0b755e7e6a9dc6c4a01e577b937c4683414adeed)), closes [#760](https://github.com/LocalCrag/LocalCragApp/issues/760)
* **ranking:** add possibility to set the number of considered weeks for rankings ([#777](https://github.com/LocalCrag/LocalCragApp/issues/777)) ([021c671](https://github.com/LocalCrag/LocalCragApp/commit/021c671b8be3381b873f1502cb813576d4286584)), closes [#582](https://github.com/LocalCrag/LocalCragApp/issues/582)

## [1.22.1](https://github.com/LocalCrag/LocalCragApp/compare/v1.22.0...v1.22.1) (2025-10-06)


### Bug Fixes

* **account:** fix progress calculation with active grade filters ([#773](https://github.com/LocalCrag/LocalCragApp/issues/773)) ([cda3111](https://github.com/LocalCrag/LocalCragApp/commit/cda311100da23b637f3fa64d0e27ee5336575dc2))
* **ascents:** hide skipped hierarchy levels in ascent list ([#775](https://github.com/LocalCrag/LocalCragApp/issues/775)) ([8d66a13](https://github.com/LocalCrag/LocalCragApp/commit/8d66a1357de5ca7651926ab78a421f3ba5175cd8)), closes [#761](https://github.com/LocalCrag/LocalCragApp/issues/761)
* **topo:** fix line path and topo image ordering if there exist archived lines and topo images ([#774](https://github.com/LocalCrag/LocalCragApp/issues/774)) ([8d8ff39](https://github.com/LocalCrag/LocalCragApp/commit/8d8ff39b3be58adc69ae93f9ee997fecac693795)), closes [#758](https://github.com/LocalCrag/LocalCragApp/issues/758)

# [1.22.0](https://github.com/LocalCrag/LocalCragApp/compare/v1.21.0...v1.22.0) (2025-10-01)


### Features

* **topo:** add laydown start ([#768](https://github.com/LocalCrag/LocalCragApp/issues/768)) ([7ea6fda](https://github.com/LocalCrag/LocalCragApp/commit/7ea6fdae4fb64bc2175ec018c6a52d0b0c2868c3))
* **topo:** configurable default starting position ([#769](https://github.com/LocalCrag/LocalCragApp/issues/769)) ([10940b4](https://github.com/LocalCrag/LocalCragApp/commit/10940b40db6164f6abe509c86f71a9a1a2aad4c0))

# [1.21.0](https://github.com/LocalCrag/LocalCragApp/compare/v1.20.0...v1.21.0) (2025-09-29)


### Features

* **topo:** line batch editor ([#766](https://github.com/LocalCrag/LocalCragApp/issues/766)) ([3665c53](https://github.com/LocalCrag/LocalCragApp/commit/3665c53f2403648048bc493209bee4ce247788dc))

# [1.20.0](https://github.com/LocalCrag/LocalCragApp/compare/v1.19.3...v1.20.0) (2025-08-05)


### Bug Fixes

* **topo:** fix editing first ascent date ([#752](https://github.com/LocalCrag/LocalCragApp/issues/752)) ([137c6c2](https://github.com/LocalCrag/LocalCragApp/commit/137c6c229b984dc8fe2690ecbc3d17ce8e1f7d29))


### Features

* **topo:** add option to specify the first ascent date as date, not only year ([#751](https://github.com/LocalCrag/LocalCragApp/issues/751)) ([d474afc](https://github.com/LocalCrag/LocalCragApp/commit/d474afc2988ef60b02b71694db7f2cfa6202c821)), closes [#706](https://github.com/LocalCrag/LocalCragApp/issues/706)
* **topo:** allow setting display of user grades and ratings separately ([#753](https://github.com/LocalCrag/LocalCragApp/issues/753)) ([bff0cbd](https://github.com/LocalCrag/LocalCragApp/commit/bff0cbd9935442c8c351204235be4ea2a51e6c0f)), closes [#707](https://github.com/LocalCrag/LocalCragApp/issues/707)

## [1.19.3](https://github.com/LocalCrag/LocalCragApp/compare/v1.19.2...v1.19.3) (2025-07-11)


### Bug Fixes

* **ascents:** fix serialization of ascents to utc ([#749](https://github.com/LocalCrag/LocalCragApp/issues/749)) ([6bc80e4](https://github.com/LocalCrag/LocalCragApp/commit/6bc80e4241543d9ae86d8fa152e35ffa47e5a790))

## [1.19.2](https://github.com/LocalCrag/LocalCragApp/compare/v1.19.1...v1.19.2) (2025-07-06)


### Bug Fixes

* **ascents:** ascent list doesn't show no ascents alert while it's still loading anymore ([#731](https://github.com/LocalCrag/LocalCragApp/issues/731)) ([c67e05b](https://github.com/LocalCrag/LocalCragApp/commit/c67e05b51ec6ec9d71813c222d752e0207481d04)), closes [#721](https://github.com/LocalCrag/LocalCragApp/issues/721)
* **ascents:** fix an issue where ascents could not be ordered by grades anymore ([#734](https://github.com/LocalCrag/LocalCragApp/issues/734)) ([c1ec30a](https://github.com/LocalCrag/LocalCragApp/commit/c1ec30a8da3b0d75969d608606086a1042fa95ff)), closes [#729](https://github.com/LocalCrag/LocalCragApp/issues/729)
* **core:** docker postgres extensions are now installed via migration ([#744](https://github.com/LocalCrag/LocalCragApp/issues/744)) ([cbb3c13](https://github.com/LocalCrag/LocalCragApp/commit/cbb3c1312116c101db9b22c56d8c83e6e1016bdd))

## [1.19.1](https://github.com/LocalCrag/LocalCragApp/compare/v1.19.0...v1.19.1) (2025-06-21)


### Bug Fixes

* **ranking:** ranking ui adapts to prevalent line type ([#724](https://github.com/LocalCrag/LocalCragApp/issues/724)) ([69036dc](https://github.com/LocalCrag/LocalCragApp/commit/69036dca31caf1b5324b9d0974dfc2f00422dbfe)), closes [#652](https://github.com/LocalCrag/LocalCragApp/issues/652)
* **search:** improve relevance of search results ([#723](https://github.com/LocalCrag/LocalCragApp/issues/723)) ([f9e25b3](https://github.com/LocalCrag/LocalCragApp/commit/f9e25b3c800d4036c9090a94f8e75e5f6d282ef1)), closes [#317](https://github.com/LocalCrag/LocalCragApp/issues/317)

# [1.19.0](https://github.com/LocalCrag/LocalCragApp/compare/v1.18.1...v1.19.0) (2025-06-04)


### Features

* better cookie button label ([#710](https://github.com/LocalCrag/LocalCragApp/issues/710)) ([3fd5817](https://github.com/LocalCrag/LocalCragApp/commit/3fd581741ae54b96714312a7ac0caf2d980d3bce)), closes [#648](https://github.com/LocalCrag/LocalCragApp/issues/648)

## [1.18.1](https://github.com/LocalCrag/LocalCragApp/compare/v1.18.0...v1.18.1) (2025-06-03)


### Bug Fixes

* **history:** history page does not crash anymore ([#708](https://github.com/LocalCrag/LocalCragApp/issues/708)) ([a814426](https://github.com/LocalCrag/LocalCragApp/commit/a8144262a0002e516db41401fe813c3373beb671))

# [1.18.0](https://github.com/LocalCrag/LocalCragApp/compare/v1.17.1...v1.18.0) (2025-05-24)


### Features

* **topo:** add closed reason in list views ([#700](https://github.com/LocalCrag/LocalCragApp/issues/700)) ([acf9ed2](https://github.com/LocalCrag/LocalCragApp/commit/acf9ed2c505dd4ec538d75975af6ef080c1150c4))

## [1.17.1](https://github.com/LocalCrag/LocalCragApp/compare/v1.17.0...v1.17.1) (2025-05-20)


### Bug Fixes

* add back missing ratings in line list ([#697](https://github.com/LocalCrag/LocalCragApp/issues/697)) ([499087d](https://github.com/LocalCrag/LocalCragApp/commit/499087df91a9f6a8649e28807f7715b5c8296f6e))
* ascents cannot be logged around midnight ([#696](https://github.com/LocalCrag/LocalCragApp/issues/696)) ([69bc54c](https://github.com/LocalCrag/LocalCragApp/commit/69bc54c6651c7ab975cc813fb074526ddb11f7ef))
* **ascents:** ascent lists do not contain wrong data anymore ([#691](https://github.com/LocalCrag/LocalCragApp/issues/691)) ([be8ea49](https://github.com/LocalCrag/LocalCragApp/commit/be8ea49ecffd4769cad4d5d05f74d04a7458e02d)), closes [#687](https://github.com/LocalCrag/LocalCragApp/issues/687)
* don't show gallery loading skeleton when no images are loading ([#694](https://github.com/LocalCrag/LocalCragApp/issues/694)) ([b4debe1](https://github.com/LocalCrag/LocalCragApp/commit/b4debe1a333d823bcd83c996df901c29770dc228)), closes [#680](https://github.com/LocalCrag/LocalCragApp/issues/680)
* line form fa year is not initialized in edit mode ([#698](https://github.com/LocalCrag/LocalCragApp/issues/698)) ([639d84a](https://github.com/LocalCrag/LocalCragApp/commit/639d84a082ab9cd061af44e769fde81661f504a7))
* make bar chart labels visible again ([#695](https://github.com/LocalCrag/LocalCragApp/issues/695)) ([02a9e00](https://github.com/LocalCrag/LocalCragApp/commit/02a9e00407adf4fc3357e536b206dc931c3a1ab6))
* voting calculated wrong user grades ([#699](https://github.com/LocalCrag/LocalCragApp/issues/699)) ([1d9d6a1](https://github.com/LocalCrag/LocalCragApp/commit/1d9d6a1378d1fe5ed534176f8455855936aebb06))

# [1.17.0](https://github.com/LocalCrag/LocalCragApp/compare/v1.16.3...v1.17.0) (2025-05-17)


### Features

* **ascents:** ascents can influence the line grade ([#654](https://github.com/LocalCrag/LocalCragApp/issues/654)) ([156081d](https://github.com/LocalCrag/LocalCragApp/commit/156081d2fc4c25cd6c03d75f7c98d6c5024c8f40)), closes [#653](https://github.com/LocalCrag/LocalCragApp/issues/653)

## [1.16.3](https://github.com/LocalCrag/LocalCragApp/compare/v1.16.2...v1.16.3) (2025-04-15)


### Bug Fixes

* **core:** remove fileinput capture attribute that forces capture on mobile ([#679](https://github.com/LocalCrag/LocalCragApp/issues/679)) ([d8278bb](https://github.com/LocalCrag/LocalCragApp/commit/d8278bb2657a75b1fd2747446e4f214a10e7a688))

## [1.16.2](https://github.com/LocalCrag/LocalCragApp/compare/v1.16.1...v1.16.2) (2025-04-15)


### Bug Fixes

* **core:** prevent multiple header menus being open at the same time ([#674](https://github.com/LocalCrag/LocalCragApp/issues/674)) ([a3c1b2c](https://github.com/LocalCrag/LocalCragApp/commit/a3c1b2c83f9dc11499abb48ae9c73992d9eef0e7)), closes [#386](https://github.com/LocalCrag/LocalCragApp/issues/386)
* **core:** set max width to content container ([#677](https://github.com/LocalCrag/LocalCragApp/issues/677)) ([3e65f5a](https://github.com/LocalCrag/LocalCragApp/commit/3e65f5a96641dc8ce71513119094b287121023dd)), closes [#645](https://github.com/LocalCrag/LocalCragApp/issues/645)
* **search:** change elliptical search item avatars to circular avatars ([#669](https://github.com/LocalCrag/LocalCragApp/issues/669)) ([246f1fa](https://github.com/LocalCrag/LocalCragApp/commit/246f1faf3114152f0a39f443d1998d47de234f33))
* **topo:** allow camera capture for the file upload ([#665](https://github.com/LocalCrag/LocalCragApp/issues/665)) ([af9ee84](https://github.com/LocalCrag/LocalCragApp/commit/af9ee84aee2936743ac0ad4cdc112b772e3129f0))
* **topo:** fix barchart and stacked chart numbers to correctly include ungraded lines ([#670](https://github.com/LocalCrag/LocalCragApp/issues/670)) ([28060ad](https://github.com/LocalCrag/LocalCragApp/commit/28060add04981297586d7451b78548032a9623e6)), closes [#646](https://github.com/LocalCrag/LocalCragApp/issues/646)
* **topo:** fix issue where line style description was wrapping below line name in topo image view ([#678](https://github.com/LocalCrag/LocalCragApp/issues/678)) ([137ec11](https://github.com/LocalCrag/LocalCragApp/commit/137ec114e0e97e97758ee58ba5f06e021c9ab606)), closes [#664](https://github.com/LocalCrag/LocalCragApp/issues/664)
* **topo:** fix null pointer error in line ascents list ([#675](https://github.com/LocalCrag/LocalCragApp/issues/675)) ([e4ce001](https://github.com/LocalCrag/LocalCragApp/commit/e4ce001d81f67fef6f8ece7a7d45a5671deaf8d3))
* **topo:** numbers of unhovered lines are no longer layered above the highlighted hovered line path ([#673](https://github.com/LocalCrag/LocalCragApp/issues/673)) ([2cf67eb](https://github.com/LocalCrag/LocalCragApp/commit/2cf67eb0299627180b105f01ce6ebaf65239c200)), closes [#445](https://github.com/LocalCrag/LocalCragApp/issues/445)
* **topo:** prevent data to be reloaded on vertical swipes started on sliders [#671](https://github.com/LocalCrag/LocalCragApp/issues/671) ([#672](https://github.com/LocalCrag/LocalCragApp/issues/672)) ([72e9548](https://github.com/LocalCrag/LocalCragApp/commit/72e9548a9f7620582d25805e268b1e7e3b1dc82c)), closes [#643](https://github.com/LocalCrag/LocalCragApp/issues/643)
* **topo:** trying to access a secret spot url without permission navigates to not found page ([#676](https://github.com/LocalCrag/LocalCragApp/issues/676)) ([1a45a2d](https://github.com/LocalCrag/LocalCragApp/commit/1a45a2d95ff5420f13aebddf242bfae7011047dd)), closes [#351](https://github.com/LocalCrag/LocalCragApp/issues/351)

## [1.16.1](https://github.com/LocalCrag/LocalCragApp/compare/v1.16.0...v1.16.1) (2025-04-05)


### Bug Fixes

* update out of date piplock file ([61f7382](https://github.com/LocalCrag/LocalCragApp/commit/61f73821c3795f8ec079e06b42146a22b74b0554))

# [1.16.0](https://github.com/LocalCrag/LocalCragApp/compare/v1.15.0...v1.16.0) (2025-04-05)


### Features

* migrate to Angular 19 and primeng 19 ([#647](https://github.com/LocalCrag/LocalCragApp/issues/647)) ([40c1e53](https://github.com/LocalCrag/LocalCragApp/commit/40c1e5388aedf4b2abed606265c93c55f754da3a))

# [1.15.0](https://github.com/LocalCrag/LocalCragApp/compare/v1.14.6...v1.15.0) (2025-02-28)


### Bug Fixes

* **topo:** fix grade distribution bar chart displayed total count ([#636](https://github.com/LocalCrag/LocalCragApp/issues/636)) ([ec34686](https://github.com/LocalCrag/LocalCragApp/commit/ec346865f52d94869937771414c1ace74f58299d))
* **ui:** colorpicker is no longer partially hidden ([#620](https://github.com/LocalCrag/LocalCragApp/issues/620)) ([c7dd715](https://github.com/LocalCrag/LocalCragApp/commit/c7dd7154c23696a6ef6d241b7205a698265efed2))
* **ux:** drawn lines are clickable when adding new lines ([#609](https://github.com/LocalCrag/LocalCragApp/issues/609)) ([f3fd943](https://github.com/LocalCrag/LocalCragApp/commit/f3fd943741eb368da88f29d2e8ab600516cf496c))


### Features

* **ui:** logo, header menu entries and crag/sector/area lists have real <a> links ([#616](https://github.com/LocalCrag/LocalCragApp/issues/616)) ([7909fc2](https://github.com/LocalCrag/LocalCragApp/commit/7909fc216cc97c988ff41c4a923f78dc5bafd5d6)), closes [#490](https://github.com/LocalCrag/LocalCragApp/issues/490)

## [1.14.6](https://github.com/LocalCrag/LocalCragApp/compare/v1.14.5...v1.14.6) (2025-02-26)


### Bug Fixes

* **core:** delete unused translation ([#634](https://github.com/LocalCrag/LocalCragApp/issues/634)) ([8881e40](https://github.com/LocalCrag/LocalCragApp/commit/8881e4083e0e46a5790b6eab9948977eb8610497))

## [1.14.5](https://github.com/LocalCrag/LocalCragApp/compare/v1.14.4...v1.14.5) (2025-02-26)


### Bug Fixes

* **topo:** fix inconsistent translation ([#633](https://github.com/LocalCrag/LocalCragApp/issues/633)) ([1a0ddde](https://github.com/LocalCrag/LocalCragApp/commit/1a0ddde660813fb2d9f9d686751c78d551c6d886)), closes [#589](https://github.com/LocalCrag/LocalCragApp/issues/589)

## [1.14.4](https://github.com/LocalCrag/LocalCragApp/compare/v1.14.3...v1.14.4) (2025-02-26)


### Bug Fixes

* **topo:** fix typo ([#629](https://github.com/LocalCrag/LocalCragApp/issues/629)) ([a23afee](https://github.com/LocalCrag/LocalCragApp/commit/a23afeed68ff6011814f474b442e923e007cbe34))

## [1.14.3](https://github.com/LocalCrag/LocalCragApp/compare/v1.14.2...v1.14.3) (2025-02-26)


### Bug Fixes

* **translations:** fix gym translation for FA ([#606](https://github.com/LocalCrag/LocalCragApp/issues/606)) ([97db3d5](https://github.com/LocalCrag/LocalCragApp/commit/97db3d5a724f85e048086c1701ce74f42346e2b5))
* **ui:** fix coloring of line indices in topo image list ([#608](https://github.com/LocalCrag/LocalCragApp/issues/608)) ([b0b7174](https://github.com/LocalCrag/LocalCragApp/commit/b0b7174be07bda9b901336e0fb8ff2376235d895))
