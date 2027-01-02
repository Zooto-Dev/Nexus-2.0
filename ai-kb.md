# Nexus 2.0 help guide (for Ask Nexus)

Written from the app code: every screen, menu path, how to do each job, what each status means and what changes it, and common problems with fixes. No real names or data.

## Basics > Login, OTP and password
Menu: Login page (before the app opens). Change password: click your name (top right) > Change password. Sign out: same menu > Sign out.
Who: Anyone who has a user in Users & Access with a login and status Active.
Purpose: Sign in with email + password, or with your mobile number and a 6-digit OTP sent on WhatsApp.
How to:
1. Email sign in: type Email and Password, click Sign in. Keep "Remember my email" ticked to have the email filled next time. The eye icon shows or hides the password.
2. OTP sign in: click "Sign in with mobile number (WhatsApp OTP)". Type your 10-digit mobile number and click Send OTP.
3. Type the 6-digit "OTP from WhatsApp" and click Verify & sign in. The OTP works for a few minutes only (the screen tells you how long, normally 3).
4. No OTP? Wait 30 seconds; the "Send the OTP again" link appears. "Back to email sign in" goes back.
5. Change password: name menu > Change password > Current password, New password (at least 6 characters), Repeat new password > Change password. You stay signed in; other devices keep working until they sign out.
Values & status: A new user's first password is their mobile number if the Admin left Password empty when creating the login. User Status Active / Inactive (set in Users & Access).
Effects: After sign in the app opens Home (or My Tasks for people who have tasks but no Home access).
Problems & fixes:
- "This email is not registered in Nexus. Ask an admin." -> no user has that email in Users & Access -> Super Admin adds the user or corrects the email.
- "This user is deactivated." -> user Status is Inactive -> Super Admin sets Status Active in Users & Access > Edit.
- Wrong password / cannot log in -> password does not match the login -> use WhatsApp OTP, or ask the Super Admin to type a new Password in Users & Access > Edit (there is no "forgot password" link).
- "Could not reach the login server ... Check the internet" or "Data did not load from the cloud" -> network problem -> check the internet and press Retry / sign in again.
- OTP not coming -> number must be 10 digits starting 6-9 and must be the mobile saved on your user; the screen gives the same answer for every number, so a wrong number shows no error -> ask the Super Admin to check your Mobile in Users & Access, wait 30 s and use "Send the OTP again", or sign in with email.
- "Enter the 6-digit OTP from WhatsApp." -> fewer than 6 digits typed -> type the full code.
- "This login is not linked to a Nexus user. Ask an admin." -> OTP was right but no user has that login email -> Super Admin fixes the user's email.
- Change password says "The current password is wrong." -> current password typed wrong -> retype it; if you do not know it, ask the Super Admin to set a new one.
Keywords: login nahi ho raha, sign in, password bhool gaya, forgot password, otp nahi aa raha, whatsapp otp, password change kaise kare, deactivated, email not registered, logout, sign out

## Basics > Menu, screen access and asking for access
Menu: Left side menu. Access request: Home > + Raise Ticket > Regarding = "Access needed".
Who: Everyone. What you see depends on your access (Super Admin sees everything).
Purpose: The menu shows only the screens you are allowed to open. Access is set per screen as No access / View / Edit.
How to:
1. If a screen is missing or shows "You do not have access to this screen. Ask an admin to update your role.", go to Home and click + Raise Ticket.
2. Regarding: Access needed. Which screen / data: pick the screen. What access: View only, or View and edit. Add Detail and click Raise.
3. The request goes to the Super Admin (Home > Approvals > Access requests). When approved you get the access at once (refresh the page if the menu has not changed).
Values & status: Access level per screen: No access, View, Edit. Order that decides it: Person > Designation > Department > Role; Super Admin always has Edit. Admin role has Edit everywhere unless limited in Access. Access ticket status: Pending approval > Closed (Approved / Rejected).
Effects: Approval writes a Person-level access for that screen. View lets you open the screen; Edit is needed for buttons that save.
Problems & fixes:
- Menu item missing -> your access for that screen is No access -> raise an "Access needed" ticket or ask the Admin to set it in Users & Access > Access.
- "You do not have access to this screen." -> you opened a link to a screen you cannot view -> same as above.
- "You do not have edit access to <module>." when clicking a button -> you have View only -> ask for "View and edit".
- "You already have view access to this screen." when raising a ticket -> you already have that level -> ask for View and edit if you need to save.
- Users & Access > Manage Users not visible to Admin -> user management is Super Admin only by design.
- Change History tab missing -> Super Admin only.
Keywords: access nahi hai, screen nahi dikh rahi, menu me option nahi hai, you do not have access, permission chahiye, access kaise mange, view edit access, raise ticket access needed

## Admin > Users & Access > Manage Users
Menu: Operations > Users & Access > Manage Users
Who: Super Admin only.
Purpose: Create, edit, deactivate or delete users and their logins.
How to:
1. Click + New user. Fill Name *, Email (login), Department *, Designation *, Reports to, Role *, Password, Mobile * (10 digits), Status.
2. Leave Password empty and the first password becomes the mobile number.
3. Click Edit on a row to change details. A new value in Password sets a new password. Changing Email moves the login to the new email (same password).
4. Create logins (cloud) makes logins for users who have an email but no login yet.
5. To stop someone, set Status = Inactive. Delete user needs a Reason.
Values & status: Role: User, Admin, Super Admin (only a Super Admin can make a Super Admin). Doer name (FMS) is the name tasks are assigned to; a warning sign shows if two users share it. Status Active / Inactive. Password column shows "set by user" after the person changed it.
Effects: Department + Designation decide default access (Access screen). Mobile is used for WhatsApp OTP login, Ask Nexus on WhatsApp and notifications. Every change goes to the Audit Log.
Problems & fixes:
- "Mobile must be 10 digits." -> mobile empty or wrong -> type a 10-digit number starting 6-9.
- "This email already has a user." -> email used by another user -> use a different email or edit that user.
- "Password must be at least ... characters." -> password too short -> type a longer one.
- New person cannot log in -> user has no login, or Status is Inactive -> open Edit, check Email and Status, Save (login is created), first password = mobile if left blank.
- Tasks not reaching a person -> doer name missing or duplicate -> Super Admin fixes Doer name (FMS) in Edit.
Keywords: naya user kaise banaye, new user add, user delete, password reset karna, login banana, deactivate user, role change, doer name, mobile number update

## Admin > Users & Access > Access
Menu: Operations > Users & Access > Access
Who: Anyone with Edit on Access (Super Admin always). View access shows the settings read-only.
Purpose: Decide who can see / edit each screen and approval right, by Role, Department, Designation or Person.
How to:
1. Pick a tab: Role, Department, Designation or Person, then pick the role / department / designation / person.
2. Click a menu group (Purchase, Store, Dispatch, Approvals ...) to open its screens.
3. For each screen choose Auto, No access, View or Edit. Use "Set all..." on an open group to set all its screens at once.
4. On the Person tab the Final column shows the result and where it comes from (Person, Designation, Department, Role).
5. Clear all resets the chosen role / department / designation / person to Auto.
Values & status: Auto = take the level from the next step down (Person > Designation > Department > Role). Approvals group: PO approval, Invoice approval, Requisition issue approval, Excess material approval, BOM approval (Edit = may approve). Super Admin is always Edit and cannot be changed.
Effects: Saves at once ("Saved."), the menu updates, and the change is written to the Audit Log (access.edit).
Problems & fixes:
- Gave Department access but one person still cannot open it -> a Person or Designation setting wins over Department -> check the Person tab, Final column, and set that row to Auto or Edit.
- Dropdowns greyed out -> you have View only on Access, or you picked Super Admin -> ask the Super Admin.
- Approve button not showing (PO / invoice / BOM) -> needs the matching row in the Approvals group set to Edit (or Admin role).
Keywords: access kaise de, permission set karna, department access, designation access, screen access, approval right dena, bom approval access, view edit no access

## Admin > Settings
Menu: Operations > Settings (tabs: Settings, BOM Sections, Team Hierarchy, Production Lines)
Who: View to see, Edit on Settings to change.
Purpose: Company details, working calendar for all TATs and delays, holidays, dropdown options, rows per page, backup.
How to:
1. Change a field and leave it; it saves by itself ("Saved.").
2. Working calendar: Office opens / closes, Lunch from / to, Weekly off days, Half-day TAT (Exact or Sheet style).
3. Holidays: pick Date, type Name, click Add; x removes one.
4. Dropdown Options: comma-separated lists for Category, Style, Channel, Gender, Packing, Production Line, Picker Name, Process, Production Stage.
5. Rows per page: set "All tables (default)" or one table / screen (10, 15, 20, 25, 50, 100, All).
6. Data: Download full backup (JSON); Restore backup (Edit only).
Values & status: Default rows per page is 20. Timings must be open < lunch from <= lunch to < close. At least 2 working days must stay.
Effects: Calendar and holiday changes recalculate every planned time, TAT and delay ("Saved. Planned times recalculated."). Option changes update every dropdown. All changes go to the Audit Log.
Problems & fixes:
- Fields greyed out -> no Edit on Settings -> ask Admin.
- "Timings must be: open < lunch from <= lunch to < close." -> times in wrong order -> fix the times.
- "At least one option is required." -> a dropdown list was emptied -> keep at least one value.
- Table shows too few / too many rows -> Rows per page -> change it here for that screen or for all tables.
- "Your email is not in this backup — restore refused" -> backup does not contain your user -> use a correct backup.
Keywords: settings kahan hai, holiday add karna, office time change, tat calendar, weekly off, dropdown option add, rows per page, page size, backup download

## Admin > Audit Log and Change History
Menu: Operations > Audit Log & History (tabs: Audit Log, Change History)
Who: Audit Log: access to Audit Log. Change History: Super Admin only.
Purpose: See who did what and when; see the exact old and new values of any record and restore an old copy.
How to:
1. Audit Log: type in "Search user / action / order..." (user name, action like dispatch.report, rfd.receive, invoice.paid, access.edit, or a number). Latest 500 events show.
2. Change History: filter by area (All areas or a collection), Everyone / one user, From and To dates. Click Refresh to reload.
3. Click a row to see Before / After. "All changes of this record" shows its full history. "Restore the "Before" copy" puts the old values back.
Values & status: Audit columns: Date & Time, User, Action, Ref, What changed. Change History actions: add, change, delete; it is written by the database and cannot be edited.
Effects: A restore saves the old copy back and is itself recorded (history.restore).
Problems & fixes:
- "Super Admin only." on Change History -> it is Super Admin only -> ask the Super Admin.
- "Live mode only." -> Change History works only on the live cloud data, not in demo / local mode.
- Cannot find an entry -> only the latest 500 audit rows are shown -> search with a specific number or user.
Keywords: kisne change kiya, who changed, audit log, history dekhni hai, purana data wapas, restore, delete kisne kiya, change history

## Admin > WhatsApp and Mail Log
Menu: Operations > WhatsApp & Mail Log (tabs: WhatsApp, Mail Log)
Who: WhatsApp chats: Admin and Super Admin (cloud mode). Mail Log: access to Audit Log; Resend / Send queued for Admin.
Purpose: Read and answer WhatsApp chats of the company number, and check every mail Nexus sent.
How to:
1. WhatsApp: pick a chat on the left (search name, number or message; All / Unread). Type and send, attach photo / file, reply, forward, react.
2. + New chat sends the approved hello template to a Nexus user or vendor.
3. Mail Log: filter by status. Resend sends one failed mail again; Send queued pushes all waiting mails.
Values & status: Mail status: Queued, Sent, Failed, No recipient. WhatsApp log status: Sent, Failed, No mobile, Not set up.
Effects: Messages and mails are stored for everyone with access to see.
Problems & fixes:
- "Reply closed — no message from this number in the last 24 hours." -> WhatsApp allows only a template outside 24 hours -> click Send hello template; when they reply, free text and files open for 24 h.
- "(not a Nexus user or vendor, so no template can go)" -> number not saved on a user or vendor -> add it there first.
- "Only Admin and Super Admin can see WhatsApp chats" -> role is not Admin -> ask Admin.
- Mail "No recipient" -> the person has no email in Users -> Super Admin adds the email, then resend.
- No Resend button on a dispatch report mail -> mails with a PDF are resent from Dispatch > RFD & Dispatch Tracker > Dispatch Reports > Resend mail.
Keywords: whatsapp message nahi gaya, mail nahi gaya, mail log, resend mail, whatsapp inbox, chat reply, 24 hour window, template, no recipient

## Home > My dashboard (all users)
Menu: Home
Who: Anyone with Home access.
Purpose: Your own work in one place: tasks, delays, escalations, score and requests.
How to:
1. Top cards: Score (30 days), Delayed, Pending today, Upcoming, Completed, Held up. Click a card to filter the task list.
2. Tabs: My work, Held up, Escalations, My team (heads of department), Score, My requests, Open activities, Company (Admin only).
3. + Raise Ticket raises a ticket (also for access). Feedback sends feedback about a screen.
Values & status: Task status: Delayed (past planned time), Pending (due today), Upcoming (planned later), Completed. Score: 0 is best on the Score tab. My requests: Pending, Approved, Rejected, Amend, Hold for POs, invoices, swatches you sent.
Effects: Read-only view; work is done on the linked screens.
Problems & fixes:
- Home shows old numbers -> Home refreshes about every minute, but not while you are typing in a box -> click outside the box or reload the page.
- A task is missing -> it is assigned by doer name -> ask the Super Admin to check your Doer name in Users & Access.
- My team tab missing -> it shows only if people report to you (Reports to in Users).
Keywords: home dashboard, mera kaam, delayed task, score kaise badhe, held up, my requests, escalation, raise ticket, feedback

## Home > Super Admin dashboard
Menu: Home (when the Super Admin looks at their own Home)
Who: Super Admin.
Purpose: Everything waiting for the Super Admin and where the company is slow.
How to:
1. Section tabs: Approvals, Escalations, COGS, Excess, Delay, Score, My requests. A number on a tab = items waiting.
2. Approvals: Excess approvals, PO approvals, Price approvals (Approve selected / Reject selected / Approve all), Access requests (approve / reject), sample and stock adjustment cards. "Open ›" goes to the full screen.
3. Escalations: second escalations only the Super Admin can close.
4. COGS: selling price minus COGS per article, by period. Excess: purchase and issue above the requirement. Delay: Held up by person and By process (pick dates). Score: department / doer scores.
5. "Showing" box (top): pick any doer to see their Home; Full summary opens their score detail.
Values & status: Sent back for correction rows are not with the Super Admin; the raiser has to correct and resend.
Effects: Approving here is the same as approving on the approval screen.
Escalations tab: shows ONLY tickets the PC escalated by hand to Level 2 (with who escalated, when and why). Nothing reaches Level 2 by itself, and Level 1 tickets stay with the PC (see them in Operations > PC Desk or Operations > Escalations). Cards: Escalated to you, Escalated today, Oldest waiting; the table has search, Remark / Resolve / Open / Log.
Problems & fixes:
- An approval is not in the list -> it was sent back for correction (Amend) -> see "Sent back for correction"; the raiser must resend.
- Showing box missing -> only the Super Admin can view another person's Home.
Keywords: super admin home, approvals pending, escalation level 2, cogs, margin, excess purchase, delay report, showing, dusre ka home dekhna

## Dispatch > RFD Receipts (receive goods from production)
Menu: Dispatch > RFD & Dispatch Tracker > tab "RFD Receipts" (tabs are at the bottom)
Who: View Dispatch to see; Edit Dispatch to receive. Production enters the rows in Production > Production Report > RFD Handover.
Purpose: Dispatch confirms the finished pairs handed over by Production, size by size. Pairs count only after Receive.
How to:
1. Use From / To dates and the Find box (brand, sales order, article, job card, invoice) to find rows.
2. Count the pairs. Click ✓ Receive on the row. If fewer pairs came, type the real number in Received Qty (Pairs).
3. ✓ Receive all waiting marks every waiting row in the current view as received with the qty Production entered.
Values & status: Dispatch Receipt column: "Awaiting receipt" (yellow) or "Received · name · date" (green). Received Qty shown orange if it differs from RFD Qty. Only the Super Admin can ↶ Undo a receipt.
Effects: Received pairs go into RFD Received and RFD Balance in Dispatch Entries. Once received, Production cannot change or delete that row (Super Admin can). Recorded in Audit Log (rfd.receive).
Problems & fixes:
- "Only the Dispatch team marks goods received." -> no Edit on Dispatch -> ask for Dispatch edit access.
- "This sheet is view-only for you — typing is not saved." -> View only -> ask for Edit.
- Received Qty cell will not type ("Mark the row received first.") -> row not received yet -> click ✓ Receive first.
- Production says "Received by Dispatch — this row can no longer be changed here." -> row is locked after receipt -> Super Admin can Undo or change it.
- A handover row is not visible -> date filter or Find box hides it -> clear From / To and Find.
- "Nothing waiting to be received in this view." -> all rows in view already received.
Keywords: rfd receive kaise kare, rfd receipt, production se maal aaya, handover, receive all, received qty kam aaya, rfd undo, awaiting receipt

## Dispatch > Dispatch Entries, + Dispatch and Dispatch Reports
Menu: Dispatch > RFD & Dispatch Tracker > tabs "Dispatch Entries", "Dispatch Reports", "Bill Register", "Dashboard"
Who: View Dispatch to see; Edit Dispatch for + Dispatch and Resend mail. "Fill details" also for the person chosen to fill details.
Purpose: One row per brand + sales order + article + colour with order, RFD and dispatch balances; + Dispatch makes a numbered Dispatch Report for invoicing.
How to:
1. Dispatch Entries: click Production Balance for size-wise balance, Dispatched Qty or Bills for past dispatches.
2. Click + Dispatch on a row. Fill Dispatch Date *, Invoice to be made by *, Pending details to be filled by *, Remarks.
3. Type pairs per size in This Dispatch (or Fill RFD balance). Click Create report & send.
4. The report opens on screen (Print button there) and is mailed with PDF to the invoice maker (CC the brand's merchant and you). The invoice maker gets the task "Make invoice for Dispatch Report ...".
5. When that task is marked done, the details person gets "Please fill the pending details". Open it (or Dispatch Reports > Fill details), type Invoice Number *, Transport Doc Type, Transport Document No., Transporter Name, Vehicle Number, Destination, Remarks / LR / POD, then Save details.
6. Bill Register: one row per size per bill; can be typed like Excel. Dashboard: pairs per day, over-dispatch, daily control checklist.
Values & status: Group status: NO RFD, AWAITING RECEIPT, PENDING, PART DISPATCH, DISPATCHED, OVER-DISPATCH. Size status: NO ORDER QTY, PENDING, COMPLETE, EXCESS RFD. Days Pending red after 3 days. Report status: Invoice pending > Details pending > Complete. Report number like <company>/DR/<FY>/001.
Effects: Pairs count as dispatched as soon as the report is made. Save details writes the invoice and transport details on those rows and closes the details task.
Order Qty comes straight from the job card(s) of the row (all sizes), not from what was typed in RFD Receipts. Dispatch Balance = Order Qty − Dispatched Qty (yellow = still to dispatch, green = fully dispatched, red = dispatched more than ordered). RFD Balance = RFD Received − Dispatched.
Problems & fixes:
- + Dispatch says "You do not have edit access to Dispatch." -> ask for Dispatch edit.
- "Enter the pairs of at least one size." / "Choose who makes the invoice." -> fill the missing field.
- Warning "More than the RFD balance for size ..." -> you are sending more than received -> check RFD receipts first; OK only if correct.
- Mail not sent "... has no email in Users" -> invoice maker has no email -> Super Admin adds it, then Dispatch Reports > Resend mail.
- "Only <name> or the Super Admin can fill these details." -> you are not the chosen details person -> ask that person or Dispatch edit user.
- Row shows "incomplete (fix the red cells; the data is saved)" in Bill Register -> date, brand/article, size, qty or invoice missing -> fill the red cells.
- "row(s) not saved to the cloud — check the internet or your login" -> sync stuck -> keep the page open, check internet, do not close until it says saved to the cloud.
- Group not appearing in Dispatch Entries -> RFD row has no brand / sales order / article (job card number fills these) -> fix the RFD handover row.
Keywords: dispatch kaise kare, dispatch report, invoice banana, pending details, transporter, vehicle number, lr, e-way bill, rfd balance, over dispatch, part dispatch, bill register

## Dispatch > Ready to Dispatch, Upcoming Orders, Dispatch History
Menu: Dispatch > Ready to Dispatch / Upcoming Orders / Dispatch History
Who: View Dispatch to see; Edit Dispatch to save or cancel a dispatch.
Purpose: Dispatch orders whose job card has reached the Dispatch step of the flow; see what is coming; see past dispatches.
How to:
1. Ready: rows sorted by Dispatch Due. Click Dispatch on the order row.
2. In the form, check Dispatch now qty per line (defaults to pending), type Invoice no *, Vehicle no, Transporter, LR / Docket no, Date. Click Save dispatch.
3. Upcoming: open orders not yet at Dispatch, with Current Step. Click a row to open the order.
4. History: all dispatches; Export CSV; Cancel (two clicks: Cancel > Confirm cancel) on a dispatch.
Values & status: Ready count is shown on the Dispatch menu. Line shows "Not ready" / "not at Dispatch yet" until its Dispatch step opens. Orders On Hold or Cancelled never show as ready. History status: Dispatched / Cancelled. Dispatch number DSP-<year>-0001.
Effects: When all pairs of a job card are dispatched its Dispatch step closes ("order fully dispatched, FMS closed"); otherwise it is a part dispatch. Each dispatch appears in Accounts > Invoices. Cancel reopens the Dispatch step if pairs are pending again.
Problems & fixes:
- Order not in Ready -> its Dispatch step is not open yet, or it is On Hold / Cancelled, or nothing is pending -> see Upcoming for the current step.
- "Invoice no is required." -> type the invoice number.
- "Qty more than pending for ..." -> reduce the qty to the pending qty.
- "... has not reached its Dispatch step." -> that line is not ready -> set its qty to 0.
- No Dispatch / Cancel button -> View only -> ask for Dispatch edit.
Keywords: ready to dispatch, order dispatch nahi dikh raha, upcoming orders, dispatch history, dispatch cancel, part dispatch, invoice number, export csv

## Accounts > Invoices
Menu: Accounts > Invoices
Who: View Accounts to see; Edit Accounts to mark payment.
Purpose: List of invoices from dispatches and their payment status.
How to:
1. See Total invoices, Payment pending, This month at the top.
2. When money comes, click Mark received on the invoice row.
Values & status: Payment: Pending > Received (stores who and when).
Effects: Payment pending count also shows on the Admin Home (Company tab, Accounts row). Recorded in Audit Log (invoice.paid).
Problems & fixes:
- Invoice not in the list -> this screen lists dispatches saved from Dispatch > Ready to Dispatch; cancelled dispatches are hidden. Invoices typed on Dispatch Reports (RFD tracker) are in Dispatch > RFD & Dispatch Tracker > Dispatch Reports / Bill Register.
- No Mark received button -> View only on Accounts, or already Received -> ask for Accounts edit.
- Marked received by mistake -> there is no undo button here -> Super Admin can restore the old copy from Change History.
Keywords: invoice list, payment received, payment pending, mark received, accounts, bill payment, invoice nahi dikh raha

## Basics > Tables, search, print and CSV
Menu: Every list screen; search box at the top of the app.
Who: Everyone.
Purpose: Filter, sort, page, print and export tables like Excel; find an order fast.
How to:
1. Column filter: click the small arrow in a column header: Sort A to Z / Z to A, Sort by Color, Text / Number / Date Filters, search box, tick values.
2. Paging: ‹ Prev / Next › under the table; "x of y records" shows when filtered. Clear filters (or Clear sort) under the table removes them.
3. Sheet screens (RFD & Dispatch Tracker, planners): click and drag to select, Ctrl+C / Ctrl+V to and from Excel, Ctrl+Z undo, Ctrl+F find, right click for menu, F1 lists all keys; Sum / Count / Average of the selection shows at the bottom. Cells save when you leave them; no Save button.
4. Print: Print button on the screen (menu and buttons are not printed). Documents (job card, BOM, PO, dispatch report) open in a popup with Print and x.
5. CSV: Export CSV button where offered (e.g. Dispatch History).
6. Search: press / or click "Search order no / customer", type an order no or job card no and press Enter. Exact match opens the order; otherwise Orders opens filtered.
Values & status: Filters stay while you move around until you clear them or reload the page. Rows per page come from Settings (default 20). Top bar shows Synced / Saving... / "N change(s) retrying...".
Effects: Filters and sorting only change the view, never the data.
Problems & fixes:
- Table shows fewer rows / filter stuck -> a filter is still on (funnel icon in header) -> click Clear filters under the table; in a sheet press Ctrl+Shift+L.
- "A filter or sort is on — clear it with Ctrl+Shift+L, then insert the row." -> clear filters in the sheet first.
- Data not refreshing -> the screen does not redraw while you are typing in a box (so your typing is not lost) -> finish or click outside, or reload the page.
- Top bar shows "change(s) retrying" -> not yet saved to the cloud -> check internet and keep the page open until it says Synced.
- Print shows the whole page -> use the document's own Print button (popup) for job card / BOM / report.
- Search opened the Orders list, not the order -> no exact order / job card match -> check the number.
Keywords: filter kaise lagaye, filter hatana, clear filter, page size, next page, print kaise kare, csv download, excel copy paste, search order, data refresh nahi ho raha, synced

## Basics > Notifications and mobile app
Menu: Bell icon in the top bar (computer). Phone app: app.html with tabs My tasks, To-do, My score.
Who: Everyone with a login (cloud mode).
Purpose: Get a phone / computer notification when a task comes to you or is due; do your tasks on the phone.
How to:
1. Computer: click the bell. "Notifications are on. A test notification has been sent." Click again to turn off.
2. Phone: open the Nexus phone app, tap Turn on notifications (My tasks or My score). "Send a test" checks it.
3. Install: tap Install, or browser menu > Add to Home screen. iPhone: Share > Add to Home Screen, and open Nexus from that icon.
Values & status: Notification state: On, Off, Blocked in the browser, Not available in this browser.
Effects: The phone app shows only your tasks, to-dos and score; other screens open in the full Nexus.
Problems & fixes:
- "Notifications are blocked for Nexus in this browser." -> browser blocked them -> browser Site settings > Notifications > allow, then press the bell again.
- iPhone no notification -> works only from the home screen app -> Add to Home Screen and open from there.
- Task giver sees "no notification: that person has not switched notifications on" -> the receiver must turn notifications on.
- "... that person has no Nexus login, or their login has no doer name." -> Super Admin fixes the user.
- "This phone is not registered any more" after test -> turn notifications on again.
Keywords: notification nahi aa raha, bell icon, push notification, mobile app, phone me kaise chalaye, install app, add to home screen, iphone notification

## Basics > Ask Nexus AI and WhatsApp bots
Menu: "Ask Nexus" button at the bottom right of every screen. Also on WhatsApp from your registered mobile.
Who: Only users ticked by the Super Admin in AI access (Super Admin always). Customers: only numbers saved in the brand's CDB "WhatsApp numbers".
Purpose: Ask questions about live Nexus data (orders, POs, GRNs, job cards, BOMs, stock, tasks, delays). Read only; it cannot change data.
How to:
1. Click Ask Nexus, type the question, press Enter or ➤. Starter buttons give example questions. ＋ starts a new chat, Copy copies an answer.
2. Super Admin: click the 👥 icon in the popup (AI access), tick users, Save.
3. WhatsApp (staff): send a text to the company WhatsApp number from the mobile saved on your user.
4. Customer order status: the customer sends hi / status / order / menu; buttons let them pick brand, article and colour and see each job card's current step, planned time, or Dispatched.
Values & status: Customer status lines: current step with planned time, On hold, Delayed, Dispatched (open job cards and those dispatched in the last 30 days).
Effects: Every WhatsApp AI question is written to the Audit Log (ai.whatsapp). AI access change is logged (settings.ai_access).
Problems & fixes:
- Ask Nexus button not visible -> you are not in AI access -> ask the Super Admin.
- No reply on WhatsApp from AI -> your mobile in Users does not match the sending number, or you are not in AI access -> Super Admin checks both.
- Customer gets no reply -> their number is not in the brand's CDB "WhatsApp numbers" -> add it in Merchant > CDB.
- Customer sees old step -> the status list is updated by an Admin's open Nexus session (about every 10 minutes); the reply shows "Updated:" time.
- Answer looks wrong -> "AI can make mistakes. Check important numbers." -> check on the real screen.
Keywords: ask nexus, ai kaise use kare, ai access, ai button nahi dikh raha, whatsapp bot, order status whatsapp, customer status, read only ai

## FMS > How an FMS flow works (Order to Dispatch, Sample Development)
Menu: Task > FMS · <flow name> (one entry per live flow, e.g. "FMS · Order to Dispatch")
Who: Any user with view access to the tracker module can open it. To mark a step Done you must be the step's doer with tasks edit access, or have tracker edit access.
Purpose: An FMS is a chain of steps. Each step has a doer, a start trigger, a TAT and conditions. Nexus works out the Planned time of every step and tracks Actual, Status and Delay.
How to:
1. Order to Dispatch runs once per job card (one order line). A step can instead run once per article or once per order. Shared steps show only on the first job card of that article or order.
2. Sample Development runs once per sample record.
3. Every step starts in one of these ways: "As soon as the order is punched", "When another step is done", "Some days before a date", "Some days after a date", or "On a date" (a date field on the order).
4. A step can apply to only some orders, for example only some categories. Orders it does not apply to show the step as N/A.
Values & status:
- Planned = trigger time + TAT, counted in working time only. Office hours default to 09:00-17:30 with lunch 13:00-14:00. Sunday is off, and holidays come from Settings.
- A TAT in days counts whole working days and keeps the time of day. A TAT in hours adds clock hours, then moves the result into office hours.
- "Some days before a date" counts working days back from that date.
- If the order's priority is Urgent and the step has an urgent TAT, the urgent TAT is used.
- Status values: Waiting (the trigger has not happened yet, e.g. the previous step is not done), Pending (open, before Planned), Late (open, past Planned), Done (Actual is filled), N/A, On Hold, Cancelled.
- Delay = working minutes from Planned to Actual, or to now while the step is still open.
Effects: When a step is Done, the steps that start after it open and get their Planned time. Each new doer gets a phone notification (the person who closed the step does not). Open late steps raise escalation tickets and count against the doer's score.
Problems & fixes:
- "Step shows Waiting, no date" -> its trigger has not happened (previous step not done, or the trigger date field is empty) -> finish the earlier step or fill the date on the order.
- "Step shows N/A" -> the step's "For which orders?" condition does not match this order -> this is by design. Ask the FMS owner to change the condition in FMS Builder if it is wrong.
- "Planned date jumped to next day" -> the time fell after 12:00 noon, at lunch, on a Sunday or on a holiday, so it moved to the next working time -> no fix needed.
Keywords: fms kya hai, flow kaise chalta hai, planned date kaise banti hai, TAT kaise count hota hai, working days, waiting kyon dikh raha, N/A kyon, urgent TAT, order to dispatch, sample development, O2D

## FMS > Marking a step Done, Undo, auto-close steps
Menu: Task > My Tasks (tab "Order steps (FMS)"), or the order page (open the job card from Orders or from the FMS tracker)
Who: The step's doer with tasks edit access, or anyone with tracker edit access. Undo: the person who closed the step, within 5 minutes; after that, tracker edit access is needed.
Purpose: Close FMS steps and correct mistakes.
How to:
1. Open My Tasks > "Order steps (FMS)" > Open, and find the row.
2. Click Done.
3. If the step asks for something, a box opens: a field value, an attachment, a remark or a date. Fill it and click Done.
4. A flash message appears with an Undo link. Use it if you clicked by mistake.
5. Steps set to "Finishes by itself" have no Done button. They show a link instead: "Make BOM", "Make job card", "Open", or "closes by itself".
6. The final Dispatch step shows "Dispatch →" and closes only through the Dispatch module.
Values & status: Done fills Actual with the current time and records who closed it. Delay is fixed at that moment. Undo clears Actual. Undo is blocked with "Cannot undo — next step already done" if a later step has been closed. Cancelling a dispatch re-opens the Dispatch step when pairs are still pending.
Auto-close rules (checked every minute for order job cards only, and only while the step is Pending or Late). Actual = the time of the event:
- job_card_created: every order line has a job card.
- bom_created: a BOM is made and sent for approval for every line (article + colour + brand + style).
- bom_approved: the BOM is approved for every line. BOM approval is the Development Head's own task.
- all_pos_raised: Material Tracking shows nothing left in "To order" for the job card. The Done button lists the POs still to raise.
- material_received: every approved PO line for the job card's materials is fully received.
- order_dispatched: the full order qty is dispatched.
- field_filled: a chosen order field has a value.
Effects: Next steps open and their doers are notified. Steps closed by auto-close record "System" as the one who closed them.
Problems & fixes:
- "BOM step not closing automatically" -> the rule needs a BOM for EVERY line of the job card matching its article, colour, brand and style; the approval rule needs it approved. A step also cannot close while it is Waiting or the order is On Hold -> check Development > Created BOM for each line and finish the earlier steps. The check runs every minute.
- "PO step still open" -> some material still has "To order" > 0 in Material Tracking -> click Done on the step to see the list, then raise the POs in Net Requirement.
- "Material received step open" -> a PO line for one of the job card's materials still has qty pending -> finish the GRN, or fix the PO qty.
- "Sample step not closing by itself" -> auto-close runs only for order job cards, not for sample records -> the doer clicks Done.
- "Only X (or a tracker editor) can close this step" -> you are not the step's doer -> ask the doer, or ask a tracker editor.
- "Enter <field> to close this step" / "This step needs an attachment / remark / date" -> the step requires it -> fill it in the box.
- "Undo needs tracker edit access" -> more than 5 minutes have passed, or someone else closed the step -> ask a tracker editor to use Undo on the order page.
Keywords: step done kaise kare, done button nahi aa raha, undo kaise kare, step apne aap close nahi hua, bom step close nahi ho raha, auto close, closes by itself, make bom, make job card, dispatch step

## FMS > Order On Hold, Urgent and Cancel
Menu: Merchant > Orders > open order > Priority bar (Normal / Urgent / On Hold / Cancel order)
Who: Users with orders edit access.
Purpose: Freeze, speed up or stop every FMS task of an order.
How to:
1. Open the order.
2. In the Priority bar, pick On Hold. Enter "Why on hold" and click "Hold order".
3. To release the hold, set Priority back to Normal.
4. Pick Urgent to use urgent TATs, or "Cancel order" to stop the flow.
Values & status:
- On Hold: every task of the order shows "On hold". Steps cannot be closed, and auto-close does not run. The hold time is not counted as delay. The order page shows "On hold since … by … — reason".
- Urgent: steps that have an urgent TAT get the shorter Planned time.
- Cancelled: the order's tasks drop out of task lists.
- The hold log keeps every from/to period.
Effects: Escalation tickets are not raised for held tasks. Delay and score ignore the held period. Dispatch readiness ignores held and cancelled orders.
Holding an order also holds the PO Raise tasks of its job cards and its job-card checklist tasks; open tickets of those tasks close by themselves ("Order on hold"). A hold set from the order edit form is recorded too.
Problems & fixes:
- "My order task disappeared from Open list" -> the order is On Hold or Cancelled -> check the order page; set Priority to Normal to release it.
- "Delay still shows after hold" -> only the held period is removed; delay before the hold and after the release still counts -> no fix needed.
Keywords: order hold kaise kare, hold release, urgent order, order cancel, hold me delay count hota hai kya, tasks freeze

## Task > My Tasks
Menu: Task > My Tasks
Who: Anyone with tasks view access. Admin roles, tracker editors and the PC can pick anyone. A person with team members under them (Team Hierarchy) can pick themselves, their team, or "Me + my team".
Purpose: One list of all your work: FMS steps, checklist and delegated tasks, tickets, Nexus activities, and your score.
How to:
1. Pick a tab: "Order steps (FMS)", "Checklist, delegated & tickets", "Nexus work", "Tickets" or "Score".
2. Pick a filter: Open, Delayed, Today, Upcoming, or "Done (30 days)".
3. FMS rows have a Done button. Other rows have "Open", which takes you to the screen where the work is done.
4. Use the person dropdown, if you have one, to see others.
Values & status (all tasks except FMS steps, which use the FMS statuses):
- Upcoming: planned on a later day.
- Pending: due today or already due, but not yet late.
- Delayed: open past Planned.
- On hold: held by the PC.
- Waiting: no plan yet.
- Done on time / Done late.
- The menu badge counts your open FMS steps plus your due checklist items. It turns red if any FMS step is late.
Effects: Everything listed here feeds the Scorecard and escalations.
Problems & fixes:
- "Task missing from My Tasks" -> common causes:
  (a) The step's doer code does not equal your user's Doer code (Users), e.g. the brand merchant name in CDB is spelled differently.
  (b) The step is still Waiting or Upcoming, so it is not in Open.
  (c) The step is N/A for this order.
  (d) The order is On Hold or Cancelled.
  (e) It is a per-article or per-order step, which shows only on the first job card.
  (f) A material-inward checklist task is hidden because the Material Inwarding activity already tracks that PO.
  -> Check the Doer column in Task Tracker, fix the doer in Task Setup or CDB, and check the Upcoming tab.
- "Task shows on someone else" -> the doer is worked out from Task Setup, FMS Builder or CDB at the time you look -> change the doer there.
Keywords: my tasks, mera task nahi dikh raha, task kahan hai, done kaise kare, delayed tasks, aaj ke task, upcoming tasks, badge count

## Task > To-do List
Menu: Task > To-do List
Who: Anyone with tasks access. Only users who may assign checklist tasks (Admin, Super Admin or MIS with checklist edit) can make a to-do for someone else. Everyone else keeps their own list.
Purpose: A personal reminder list. It does not count in score or escalations.
How to:
1. Click "New to-do". Fill To-do, Category, Priority, Date, Time, "Remind me" and Note. Click Add.
2. Use the row buttons: Done, Edit, "+1 day" (moves the date one day), Remove (needs a reason), and Reopen on done items.
3. Tabs: Today, Overdue, Upcoming, Done, All. Use Search to find a to-do.
Values & status: Overdue = the date has passed, or it is today and the time has passed. Today = due later today. Upcoming = a later date. Open = no date. The reminder rings at the due time minus the chosen warning.
Effects: Reminder alarm only.
Problems & fixes:
- "To-do not in my score" -> to-dos are personal and are not part of the task score -> use a checklist task or a delegation for tracked work.
Keywords: to do list, reminder kaise lagaye, todo add, personal task, +1 day

## Task > Checklist (daily / weekly recurring tasks)
Menu: Task > Checklist (menu shown to the Super Admin only). Doers see and close their checklist items in My Tasks > "Checklist, delegated & tickets", and on Home.
Who: Admin, Super Admin or MIS department with checklist edit can add tasks ("New Task" tab). The doer, or a tracker editor, marks a task done.
Purpose: Recurring tasks for a person: daily, weekly, monthly, quarterly, yearly or financial dates.
How to:
1. Go to New Task. Fill Doer, Task, Frequency (plus the schedule it asks for), Shift (G = 17:30), "To mark it done, ask for", Start Date, End Date, and Skip (Sunday / Holidays). Click "Assign Task".
2. The doer clicks Done. Add the remark, photo or file the task asks for, then click Done.
3. If the work was impossible, click "Could not do" and write why. Admin or MIS then clicks "Accept reason" (the row becomes Excused, with no delay) or Reject.
4. "Task List" shows the task rules. "All Tasks" shows each date (last 90 days and next 7). Use "Export CSV" to download.
Values & status: Planned = that date at the shift time (17:30). Status: Upcoming, Pending (today), Overdue (past Planned), Done, Not done (waiting for acceptance), Excused. Time Delay = working minutes from Planned to Actual.
Effects: Overdue items count as delay in the Scorecard and can raise escalation tickets. For checklist items, old misses older than 7 days do not raise new tickets.
Problems & fixes:
- "Can't tick tomorrow's / future checklist task" -> same-day lock: a recurring item has no Done button until its own day (status Upcoming). Delegations, one-time tasks and auto tasks can be done early -> do it on its day.
- "Only X can mark this done" -> only the doer or a tracker editor can tick it -> log in as the doer.
- "My daily task for a day I was on leave disappeared" -> daily-type tasks are hidden on days the doer has no punch in Payroll attendance, unless they were done anyway. Today is not judged until after 12:00 noon, and the user needs an employee code -> no action needed; if a day is wrongly hidden, check the attendance punch.
- "My weekly / monthly task moved to another day" -> when the doer has no punch in Payroll attendance on its day and it was not done, it moves to the next working day the doer is present (Sundays and holidays skipped). A day still to come counts as present, so it lands on the next working day.
- "I was absent but my daily tasks still show" -> the user has no employee code in Users & Access (Manage Users), so attendance cannot be matched -> the Super Admin fills the employee code (Users > Edit > Employee code, same as in Payroll).
- "Could not do still counts" -> it stays "Not done" until Admin or MIS accepts the reason -> ask them to use "Accept reason".
- "Checklist menu not visible" -> the menu item is for the Super Admin only -> use My Tasks.
- "No date comes out of this frequency" -> the frequency, start and end give no date -> fix the schedule or the dates.
Keywords: checklist, daily task, weekly task, checklist tick nahi ho raha, done button nahi hai, kal ka task aaj kaise kare, could not do, leave wale din task, checklist kaise banaye

## Task > FMS Builder
Menu: Task > FMS Builder
Who: View with builder view access. Edit, Save and Activate need builder edit access. Delete version, Delete FMS and History are for the Super Admin only.
Purpose: Design and change FMS flows: steps, doers, triggers, TAT, conditions and how each step finishes.
How to:
1. Pick the flow in the dropdown, or click "+ New FMS".
2. The tabs are Flow, Doer Tables, Simulate, and "Fields & JSON".
3. On the Flow tab, click a step or "+ Add step". Answer the questions:
   - 1 Step name
   - 2 Who does it? (One fixed person / Person from the order, e.g. brand merchant / Depends on brand (doer table) / Depends on category or other field)
   - 3 For which orders?
   - 4 When does it start?
   - 5 How much time? (working days or hours, plus "If urgent")
   - 6 How does it finish? ("Doer clicks Done" with optional field, attachment, remark or date; or "Finishes by itself" with a rule)
   - 7 Runs once per (Job card / Article / Order)
4. Use "↑ Up" and "↓ Down" to reorder steps, and "Delete step" to remove one. Steps that came after a deleted step take over its trigger.
5. To save:
   - "Save vN" updates this version, and running orders follow the change.
   - "Save as new version" creates a version that is not live.
   - "Activate vN" makes a version live. New orders use it; existing orders stay on their version.
Values & status: Errors (missing trigger, missing TAT, unknown field or step, a loop in the flow, or an auto rule with no field) block saving. Warnings include "no doer — nobody will see this task" and "doer … is not linked to any user". Every save shows what changes before you confirm.
Effects: Changing a doer or TAT on the live version moves Planned times, doers and delays of running orders.
Problems & fixes:
- "Save button disabled" -> the validation has errors -> fix the red list shown at the top.
- "Changed flow but old orders still old" -> you saved as a new version; existing orders stay on the version they started with -> edit the version they run on, or accept that only new orders change.
- "Can't delete version" -> it is live, or orders or samples run on it -> no fix while orders use it.
Keywords: fms builder, flow kaise banaye, step add kaise kare, doer kaise set kare, tat change, new version, activate, finishes by itself, condition lagana

## FMS > FMS Tracker grid
Menu: Task > FMS · <flow name>
Who: tracker view access.
Purpose: See every job card or sample of a flow in one grid, with Planned, Actual and Delay for each step.
How to:
1. If the flow has several versions, pick one at the top.
2. Type in Filter to search by job card, order, brand or article.
3. Click a row to open the order or job card page, where you can click Done or Undo.
Values & status: Cell colour follows step status: Waiting, Pending, Late, Done, N/A, On Hold. The Status column shows the order state (Open, Late, On hold, Dispatched, Cancelled).
Effects: Read only.
Problems & fixes:
- "Order not in tracker" -> it runs on another version of the flow -> switch the version at the top.
Keywords: fms tracker, sheet jaisa view, sab orders ka status, planned actual delay grid

## Operations > Task Tracker
Menu: Operations > Task Tracker
Who: tasks access. Admin roles, tracker editors and the PC see everyone. A person with a team sees themselves and their team. Others see only their own tasks.
Purpose: One table of every task in Nexus: FMS steps, Sample steps, checklist and delegations, Nexus activities, and assigned tickets.
How to:
1. Use Search or the column filters (Doer, Status, Planned, and so on).
2. The "By process" card sums Total, Done, Not done, Done late and Open late for each process.
3. Click Open on a row to go to the work. Click "Export CSV" to download.
Values & status: Status values are Upcoming, Pending, Delayed, On hold, Waiting, "Done on time" and "Done late". Delay is in working time, minus any hold time. The Escalation column shows the ticket number and level.
Effects: The same task rows feed My Tasks, the Scorecard, escalations and the PC Desk.
Problems & fixes:
- "Doer shows 'Not set'" -> no doer was found:
  - FMS step: no doer in FMS Builder, or the CDB has no merchant for the brand.
  - Nexus activity or auto task: no default doer in Task Setup and no owner on the document.
  -> Set the doer in Task Tracker > Task Setup, or fill the merchant in CDB.
- "Delay shown on the wrong person" -> a task's doer is read from the current setup (Task Setup, FMS Builder or CDB merchant), not from who did the work. Changing a doer moves old open and done tasks of running orders to the new person. Nexus activities like PO Raise go to the Task Setup doer, not the person who raised the PO. Shared per-article or per-order steps show on the first job card only -> set the right doer in Task Setup or CDB. An escalation ticket keeps the doer it had when it was raised.
Keywords: task tracker, sab ke task, not set doer, doer galat, delay galat bande pe, kis ka task pending hai, export tasks

## Operations > Task Setup (central doer / TAT / conditions)
Menu: Operations > Task Tracker > "Task Setup" tab
Who: The tab shows for admin roles only. Nexus activities and auto tasks can be changed by an admin. FMS step rows need builder edit access.
Purpose: ONE place for the doer, TAT and conditions of every task.
How to:
1. Pick an area:
   - "Nexus activities": PO Raise, PO Approval, Material Inwarding, Invoice Approval, QC Check, Swatch Approval, GRN, Excess Approval, Issuance, Issuance Approval, RFD Receive, RGP Return, RTV.
   - "Auto tasks": Packaging PPT, Debit Note, Tally Entry, Kit tasks, Borrow tasks, and others.
   - "FMS · <flow>".
   - "Picked on the document" (read only).
2. Change the TAT and Unit. Units are working hours, working days, or "Same day, by this time" (17.5 = 17:30).
3. Pick the Doer. Use "+ Condition" to give a vendor or brand its own doer.
4. Some activities default to an automatic doer:
   - Material Inwarding: the person who raised the PO.
   - Swatch Approval: the brand merchant from CDB.
   - Packaging PPT: the junior merchant from CDB.
   Picking a person makes the doer fixed. Otherwise the chosen person is only the fallback.
5. On FMS rows, "Conditions" opens FMS Builder.
Values & status: Each change saves at once and is written to the audit log. FMS changes edit the live flow, and running orders follow.
Effects: Changes who sees the task, its Planned time and delay, escalations and scores.
Problems & fixes:
- "Only an admin can change Task Setup" -> you are not an admin -> ask an admin.
- "You cannot edit FMS flows" -> builder edit access is missing -> ask the Super Admin.
- "Task Setup tab not visible" -> admin role only -> ask an admin.
Keywords: task setup, doer kaise badle, tat kaise badle, condition add, vendor wise doer, brand wise doer, kaun karega ye kaam

## Operations > Escalations (tickets for late tasks)
Menu: Operations > Escalations
Who: Super Admin and admin roles see all. Others see the tickets they are involved in: as the doer, the Level 1 owner (the PC) or the Level 2 owner. The Setup tab is for the Super Admin only.
Purpose: Late tasks get a ticket automatically. The PC resolves each ticket within N working days (default 3); if the task is still not done after that, the PC escalates it to Level 2 (Super Admin).
How to:
1. Filters: Open, Tickets (Level 1), Level 2, Resolved, All.
2. Row buttons: Remark (doer, PC or Super Admin), Hold / "Release hold" (PC or Super Admin), Escalate (PC or Super Admin, only after N working days), Resolve, and Log. At Level 1, Resolve does not close the ticket: it records what was sorted out ("Resolved · waiting for done"); the ticket closes by itself when the task is done. At Level 2, Resolve closes it.
3. Tick rows to use the bulk bar: Remark, Hold, Release hold, Escalate, Clear.
4. In Setup, set "Ticket when a task is open past its plan by" (1-8 working hours, default 3) and "PC can escalate to Level 2 after" (default 3 working days, counted from the ticket; Sundays, holidays and after-office hours do not count).
Values & status: A ticket is raised when an open task's delay (minus hold) passes the threshold. Tasks more than 30 days past plan (7 days for checklist), held tasks and demo tasks get no ticket. Level 1 owner = the PC, the user with designation "PC". If the PC is the doer, or there is no PC, the ticket goes to the Super Admin. A ticket resolves itself when the task is done ("Task done"). Resolve by hand: the Level 1 owner while at Level 1, or the Super Admin.
Effects: The PC gets her own tasks per ticket (tickets raised from 29-Dec-2026), counted in her score: "Resolve ticket ESC-…" due N working days after the ticket (done when she resolves, escalates or holds it; not made when the task got done by itself before that), and "Escalate ticket ESC-…" when the task is still not done at that point, due 1 working day later (done when she escalates or holds it, or the ticket closes). The Scorecard shows Escalations and Level 2 counts for each doer. The doer sees tickets in My Tasks > Tickets.
Problems & fixes:
- Escalate: the PC can escalate a Level 1 ticket any time (e.g. it cannot be solved). The 3 working days are her deadline: after that the button turns red and the ticket shows under "Deadline passed"; it must be escalated (or resolved) then.
- "Only the PC escalates a ticket" -> you are not the PC or the Super Admin -> ask the PC.
- "Ticket still open after I finished" -> it resolves on the next check (every 5 minutes, or when the screen opens) once the task shows Done -> refresh. If the task is still open, finish it.
Keywords: escalation, ticket kyon bana, level 2, escalate kaise kare, 3 din rule, escalation resolve, PC escalation

## Operations > PC Desk (bulk remark / hold / escalate)
Menu: Operations > PC Desk
Who: The PC (user with designation "PC") and the Super Admin only.
Purpose: The PC's workspace to follow up everyone's tasks.
How to:
0. Dashboard tab (opens first): seven cards — Ready to escalate (ticket open for the escalation days; press Escalate), Ticket open (escalation allowed from the date shown), Escalated (Level 2), Delayed no ticket yet (a ticket comes after the delay threshold; very old misses never get one), Due today, Upcoming (next 7 days), On hold. Click a card to list its tasks below; the By person table shows the same counts per doer, click a number to list that person's tasks. The line on top shows the flow: task late > ticket > can escalate > Level 2.
0b. Every list has a Search box (task, ref, party, doer, ticket no.). "Open" on a row opens a side panel with all details of the task, its ticket and history, and the actions (Remark, Hold, Escalate, Resolve, Go to screen). The Rules button explains planned, delay, ticket, escalation and hold. Tickets tab: All open / Can escalate / Level 2 pills. On hold tab: On hold now / Released / All pills.
1. Use the Tickets tab: filters "Open tickets", "Deadline passed" (3 working days over — escalate now) and "Level 2". Tick rows, then use Remark, Hold, Release hold or Escalate.
2. Use the "All tasks" tab for every open task, most delayed first. Tick rows, then use Hold or Release hold, or use the Hold button on a single row.
3. The "On hold" tab shows each hold: reason, held by, release time and hold time.
4. The Team tab shows each doer's Upcoming, Pending, Delayed, "Done (30 days)" and "Done late (30 days)". Click a number to see those tasks.
Values & status: A hold needs a reason. If a task is held after its plan, the hold counts from the Planned time, so the task shows no delay for it. Hold time is removed from delay, so it is not counted in score or escalations.
Effects: Held tasks show "On hold" and get no new escalation tickets.
Problems & fixes:
- "PC Desk says it is for the PC and Super Admin" -> your user's designation is not exactly "PC" -> ask an admin to set it in Users.
- "Hold skipped" -> the task is already on hold or already done -> no fix needed.
Keywords: pc desk, task hold kaise kare, bulk remark, bulk escalate, hold release, team tasks, follow up

## Operations > Scorecard (score formula)
Menu: Operations > Scorecard (also My Tasks > Score, and Home)
Who: Admin roles, tracker editors and the PC see everyone. A person with a team sees themselves and their team. Others see only themselves.
Purpose: Rank people by how well they finish their tasks.
How to:
1. Set the From and To dates (default: all time) and the department.
2. Click a row to open that person's tasks in Task Tracker. Click "Export CSV" to download.
Values & status:
- Counted tasks: tasks that have a Planned time and a doer (not SYSTEM), and are either done or already past Planned. A done task counts on the day it was done; an open task counts on its planned date.
- Completion% = Done / Total.
- On-time% = On Time / Done.
- Volume = Total / the highest Total in your department (max 100).
- Consistency = 100 minus the spread of monthly on-time %. With fewer than 2 months, it equals On-time%.
- Quality = 35% Completion + 35% On-time + 15% Volume + 15% Consistency.
- Score = -(100 - Quality). 0 is best. -10 or better shows green, down to -30 amber, below -30 red.
Effects: Escalations and Level 2 columns show tickets raised on the person.
Problems & fixes:
- "Score low though I did the work" -> work was done late, tasks are open past their plan (Overdue), or late tasks were put in your name because of the doer setup -> check Task Tracker for your Delayed and Done late rows; ask the PC for a hold if the delay was not your fault, or fix the doer in Task Setup.
- "Future task not in score" -> open tasks count only once their Planned time has passed -> no fix needed.
Keywords: score kaise banta hai, scorecard, mera score kam kyon, on time percent, volume, consistency, ranking

## Operations > Plan vs Actual (Nexus activities and TATs)
Menu: Operations > Plan vs Actual
Who: audit module view access.
Purpose: Planned vs actual time for every purchase, store and dispatch activity.
How to:
1. Plan vs Actual tab: filter by activity, by status (Open, "Late (open or done)", Done, All) and by Done By. Click "Export CSV" to download.
2. The Summary tab shows, for each activity: TAT, Open, Late (open), Done, Done on time, On-time % and Avg delay.
Values & status:
- Start event per activity (examples): PO Raise starts when the job card is made (one row per job card × item to order). PO Approval starts when the PO is saved. QC Check starts when the invoice is approved. Issuance starts when the requisition slip is made.
- Planned = start + TAT (set in Task Setup). Material Inwarding uses the PO expected date. RGP Return uses the expected return date.
- Status: Waiting (not started), Pending, Late, "Done on time", "Done late".
Effects: These rows appear as "Nexus work" tasks for the Task Setup doer and count in the score.
Problems & fixes:
- "PO Raise still Late though PO made" -> it is done only when the POs for that job card cover the full qty to order for the item -> raise the remaining qty.
Keywords: plan vs actual, activity tat, po raise late, kitna time laga, nexus activities

## Operations > Activity List
Menu: Operations > Activity List
Who: audit module view access.
Purpose: A read-only log of completed purchase and store work, with who did it and when.
How to: Filter the columns (Activity, Done By, Date). Click "Export CSV" to download.
Values & status: Activities shown: PO Raised, PO Approval (Approved / Rejected / Amend), Gate Entry, Invoice Approval (incl. Hold), QC Check, Swatch Approval, GRN, Excess Approval (Accepted / Rejected). Everything is read from the records themselves.
Effects: None (view only).
Problems & fixes:
- "My work not in Activity List" -> the list covers only the activities listed above -> FMS and checklist work is in Task Tracker.
Keywords: activity list, kisne kab kiya, po approval log, grn log

## Operations > EA (Delegation, MOM, CEO Decision)
Menu: Operations > EA
Who: ea view access to see it; ea edit access to add. CEO decisions are written by the Super Admin only.
Purpose: One-time delegated tasks, minutes of meetings, the CEO decision register, plus Meetings, Follow-ups, Travel and Contacts tabs.
How to:
1. Delegation tab: click "+ Delegation", fill Doer, Task, Date and "To mark it done, ask for", then click Assign.
2. Filters: Open, Done, All. Use Remove to delete a delegation (not for done ones, or ones from MOM or Decision). Use Print to print the list.
3. MOM action points and CEO decision implementation become delegations automatically.
Values & status: A delegation is a one-time checklist task. Planned = that date at the shift time (17:30). Status: Pending, Late, Done. It can be done before its date.
Effects: The doer's phone is notified at once, and again at the planned time. It shows in My Tasks > "Checklist, delegated & tickets", escalates like any task, and counts in the score.
Problems & fixes:
- "Remove button missing" -> the delegation is done, or it came from a MOM or Decision -> no fix needed.
Keywords: delegation, kaam assign kaise kare, mom, minutes of meeting, ceo decision, one time task

## Operations > Raise Ticket
Menu: Operations > Raise Ticket ("Raise ticket" button). Also from Home.
Who: Anyone can raise a ticket from Home. Assign, Start, Close and comments need tickets edit access. Access requests are approved by the Super Admin only.
Purpose: Ask for help: access, new features, corrections, wrong data or errors.
How to:
1. Click "Raise ticket". Fill Regarding (Access needed / Add something new / Correction in an entry / Wrong data showing / Cannot save / error / Other), Department, Reference No, Subject, Detail and Priority (Normal, Low, High, Critical).
2. For "Access needed", also pick "Which screen / data" and "What access". The ticket goes to the Super Admin as "Pending approval".
3. Handlers use the row buttons: Assign / Re-assign, Add (comment), Start, Close.
4. The "By person" tab counts tickets by type for each person.
Values & status:
- Status: Open, In Progress, Pending approval, Closed.
- The first Assign sets Due from the priority TAT: Critical 4 hours, High 1 day, Normal 2 days, Low 3 days. Re-assigning does not reset it.
- Escalated = Yes if the ticket is Critical or older than 48 hours and not closed.
- Auto close: approving an access request gives the access and closes the ticket automatically. Rejecting also closes it.
Effects: An assigned ticket becomes a task for the assignee and counts in their score. It is done when Closed.
Problems & fixes:
- "You already have view access to this screen" -> you already have that access -> pick a higher access level, or no ticket is needed.
- "Can't assign this ticket" -> access requests are handled by the Super Admin only; others can assign only to themselves or their team (admins and the PC can assign to anyone).
- "Department is required / Subject is required" -> fill both fields.
Keywords: ticket kaise raise kare, access chahiye, raise ticket, ticket assign, ticket close, error report, access request

## Operations > KRA (sent to Payroll ESS)
Menu: No Nexus screen. Employees see it in the Payroll employee portal as "My KRA".
Who: Runs in the background. An admin session sends every employee's KRA; any other session sends only its own.
Purpose: Shows each employee the kinds of work set in their name in Nexus.
How to: Nothing to do. It is sent about every 30 minutes.
Values & status: The KRA lists each kind of work once, with its condition and TAT. No counts or dates are sent. Sources:
- FMS steps of live flows (fixed doer, condition doer, brand merchant via CDB, doer tables)
- Nexus activities and auto tasks from Task Setup
- recurring checklists
- any other task kind the person actually gets
Effects: None in Nexus.
Problems & fixes:
- "My KRA is empty / not updating" -> the user needs an employee code and a Doer code in Users, and someone with Nexus open to send it -> ask an admin to fill the employee code.
- "Wrong work in my KRA" -> it mirrors Task Setup, FMS Builder and CDB -> fix the doer there.
Keywords: kra, my kra, mera kaam kya hai, ess kra, responsibilities

## Merchant and Development > General rules
General rules for this area:
- Screen access is set per screen in Operations > Users & Access (Access tab). The order is Person > Designation > Department > Role, and the first one that is set wins. Super Admin always has full access.
- Brand scope: someone who is not Admin or Super Admin only sees the brands where they are set as Merchandiser or Junior Merchandiser in CDB. If they are in a Merchandising department and no brand is mapped to them, they see no brand at all. This applies to Orders, Punch Order (Brand list), Job Card, Job Card Correction, Material Tracking, Sample Tracker, Article Master, BOM and Created BOM.
Keywords: rules, access, scope, merchant and development

## Merchant > Merchant Dashboard
Menu: Merchant > Merchant Dashboard
Who: module `merchant`, view.
Purpose: Shows where each open order is stuck, which steps are bottlenecks and which doer is holding the work.
How to:
1. Open the screen. Pick one brand from Brand, or leave it on "All my brands" (Admin sees "All brands").
2. Read the tiles: Open orders, Delayed orders, Late steps now, Dispatch due in 7 days, Steps on time (last 30 days).
3. Click a row in "Open orders — where each one is" to open that order.
Values & status: One row per job card. Cancelled orders are left out. Charts: Where orders are now (current step), Bottleneck steps, Delay by doer, Delayed orders by brand.
Effects: Read-only.
Problems & fixes:
- "No brand is mapped to you" -> you are not Merchandiser or Junior Merchandiser of any brand in CDB -> ask the Admin to put your name on the brand in Merchant > CDB.
- A brand is missing from the list -> same cause: brand scope comes from CDB.
Keywords: merchant dashboard, order kahan atka hai, delay kiska hai, bottleneck, mere brands, dashboard khali hai

## Merchant > Punch Order
Menu: Merchant > Punch Order
Who: module `orders`, edit.
Purpose: Enter a new buyer order. Saving it starts the order's FMS flow and gives every article line its own Job Card No (ZF-0001 style).
How to:
1. Fill the header: Order date, Brand *, Buyer PO no *, PO expiry date *, Tooling / Mould no, Category *, Channel *, Priority (Normal/Urgent), Remarks, plus any extra fields of the active FMS flow.
2. For each row: Article (pick from the list), Style, Colour, Gender, Size Run (e.g. 6-10), then type the size-wise qty in the size boxes and press "Done ✓". Packing is chosen per row.
3. Use "+ Add article" for more rows. "Repeat last order" (Alt + L) copies the last order's rows for that brand.
4. Press "Save order". "Keep as draft" saves a draft (Drafts list below the form; Load it later and Save order).
Values & status: Order No = the first line's Job Card No. Each line gets its own ZF number. Rows with the same article + colour + packing are merged and their sizes added together.
Effects: FMS (O2D) starts for the order. A new article code that is not in the Items list is added automatically. For every article with no packaging PPT, an upload task is raised on the brand's junior merchant (or the merchant / a senior merchant if no junior is set).
Problems & fixes:
- "Missing / wrong: ..." -> a required field is empty, or a row has no size-wise qty -> fill Brand, Buyer PO no, PO expiry date, Category, Channel, and the size qty for every row.
- "Brand is not in the list" / brand missing in the dropdown -> the brand is not in CDB, or it is not mapped to you -> add it in Merchant > CDB, or ask the Admin to map you as Merchandiser.
- "This order was just saved as ZF-xxxx — not saving it again" -> the same brand + PO + articles were saved less than a minute ago (double click) -> open the saved order. Do not punch it again.
- "Another order took that Job Card number — this order is now ..." -> two people saved at the same time -> nothing to do. The order was renumbered automatically.
- "duplicate size" -> the same size is entered twice in one row -> remove one.
- "No active FMS flow" -> no O2D flow is active -> the Admin must activate one in FMS Builder.
Keywords: order punch kaise kare, new order, order entry, buyer po, size run, draft order, order save nahi ho raha, brand nahi dikh raha

## Merchant > Orders (list, order page, priority, hold, cancel, edit)
Menu: Merchant > Orders (click a row to open the order page)
Who: module `orders`, view to see; edit for Edit, Priority, Hold and Cancel.
Purpose: Order register (one row per article line) and the full order page: current FMS steps, articles, dispatches, FMS timeline, job card and BOM.
How to:
1. Use the tabs Open / Late / On hold / Dispatched / Cancelled / All, or search by order no, brand, PO, article or JC. "Export CSV" downloads the list.
2. On the order page, Priority has four choices: Normal, Urgent, On Hold, Cancel order.
3. On Hold asks "Why on hold" (required). To release, set Priority back to Normal.
4. To change an order, press "Edit" on the order page. Then "Save changes".
5. The global search box: type an order no or JC no and press Enter to jump to it.
Values & status: Status column = Cancelled, On hold, Dispatched, Late (open with late steps) or Open. Priority values: blank (Normal), Urgent, On Hold, Cancelled.
Effects: On Hold puts every task of the order on hold. Hold time is not counted as delay. Cancel order sends the order-cancel WhatsApp message. Job cards of orders that are On Hold or Cancelled drop out of Material Tracking. The "Job card & BOM" section shows "No job card yet" or "No approved BOM" per line.
Problems & fixes:
- "This order has job card ZF-xxxx — it cannot be edited now" -> an order cannot be edited once a job card exists for it -> change the material with Job Card Correction. To change the order itself, the job card has to be cancelled first. There is no cancel button on the Job Card screen, so ask the Admin / Super Admin.
- "Dispatched orders cannot be edited" / no Edit button -> some quantity is already dispatched -> no edits are allowed after dispatch.
- No Priority bar -> the order is Dispatched, or you have no `orders` edit access.
- Order not visible -> brand scope (not your brand in CDB) or the wrong tab -> try the "All" tab, or ask the Admin to map the brand.
Keywords: order status, order hold kaise kare, order cancel, urgent order, order edit nahi ho raha, order kahan hai, order dhundo

## Merchant > Job Card (create, reserved / to-order material, close)
Menu: Merchant > Job Card
Who: module `merchant`; view to see, edit to create and close.
Purpose: Make the job card for one order line. It loads the approved BOM, works out the material needed and reserves free stock.
How to:
1. Press "New job card".
2. In the JOB CARD field, pick the JC No (only open order lines of your brands that have no job card yet are listed). Order details and sizes fill in.
3. The BOM loads by itself from the approved (Final) BOM of that brand + article (best colour/style match, highest version). If there is none, fill the rows by hand, or use "+ Add" or "Bulk Paste".
4. Check the sizes. The Act.Ord total must equal the order qty. Add a product photo if needed.
5. Check Norms and Supplier per item. The "Free now" column shows the free stock.
6. Press "Submit Job Card" (Ctrl+S also works).
7. Click a job card row to see it with Material Status, "Print Job Card" and "Packaging PPT". Press "Close" when it is finished.
Values & status: Status Open / Closed. Required Qty = Norms × pairs for that line (a size-wise item, such as a sole, uses that size's own qty). The Material column shows "% issued", or "No BOM".
Effects: On save, each item reserves what is free in stock now (after earlier job cards) up to Required. The message says how many items were reserved in full, in part, or not at all ("to order"). The unreserved part goes to Purchase as a requirement (Net Requirement / Material Tracking). If an item on the job card differs from the approved BOM, the BOM is updated too (matched by section + category). WhatsApp: the job card PDF goes to the merchandiser, the reservation to Store, and short items to Purchase. A mail with the PDF and the PPT link goes to the brand merchant.
Problems & fixes:
- "No approved Development BOM for this article" / BOM does not load -> the BOM is still Pending, was Rejected, or was never made -> the Development Head must approve it in Development > Created BOM. Or fill the rows by hand.
- JC No not in the list -> the order is not open (dispatched or cancelled), the brand is not mapped to you, or a job card already exists for that JC.
- "Packaging PPT for X is not uploaded yet" -> a job card cannot be saved without the article's PPT -> upload it in Merchant > Packaging PPT, or map an existing PPT to this article.
- "Act.Ord total must equal order qty" -> the size quantities do not add up to the order qty -> correct the size rows.
- "Not in the Item master" -> an item name was typed by hand -> pick the item from the dropdown list. If it is missing, create it in Development > Item Creation.
- "Size X is not in this order" / "This item has no size X" -> a size-wise item needs a matching item for every size of the order -> make the missing sizes in Item Creation.
- "Supplier not in Vendors master" -> pick a vendor from the list.
- "Norms must be greater than 0" -> enter Norms for every item.
- "This order line already has job card ..." -> it is already made. Open it from the list.
- "Resolve open corrections first" on Close -> the card has open corrections.
Keywords: job card kaise banaye, jc banana, job card nahi ban raha, bom load nahi ho raha, reserved material, to order, jc close, ppt missing

## Merchant > Material Tracking
Menu: Merchant > Material Tracking
Who: module `merchant`, view. "Book reservations" is Super Admin only.
Purpose: For every open job card item it shows: required, reserved, PO raised, transit, issued, and what is still to order. It is one list with Purchase's Net Requirement.
How to:
1. Pick Stuck / Stuck + waiting / All open. Search by job card, order or article.
2. Read the columns: REQUIRED QTY, RESERVE QTY, NEEDED BY, VENDOR / PO, TBO (= Required − Reserve), POR (PO raised), POB (= TBO − POR), ISSUED QTY, IB (= Required − Issued), STATUS.
Values & status (per line, worst first): Complete (all issued); In kit · locked; Vendor late · due <date>; To order (turns "No PO yet · N h past" and red when the job card is more than 4 hours old); Transit … to order; PO awaiting approval; Transit · due <date>; Reserved · in stock. NEEDED BY = the planned process date minus the material lead days (Settings, 7 days by default). A line turns red when it is past its Needed By date and not covered.
Effects: Read-only. Reservations hold only while the stock is physically there. The job card with the earliest plan date keeps the stock first.
Problems & fixes:
- A job card is missing here -> it is Closed, or its order is On Hold or Cancelled (those are left out), or it is not your brand.
- "No PO yet" in red -> Purchase has not raised a PO within 4 hours -> follow up with Purchase.
- Reserve is 0 for old job cards -> they were made before reservations existed -> the Super Admin presses "Book reservations".
Keywords: material tracking, maal kab aayega, material status, to order, po raise hua kya, transit, reserved stock, kitna issue hua

## Merchant > Swatch Approval
Menu: Merchant > Swatch Approval
Who: module `merchant`, edit to act. You see a row only if you are a merchant of that item's brand (Merchandiser on the inward, or the brand's Junior Merchandiser in CDB), or Super Admin, or an approver when no merchant is set.
Purpose: Decide on material that failed QC (Mismatch) at Store > QC Check.
How to:
1. Attach the approval card + sample photo, and add a Note if needed.
2. Press "Approve", "Reject" or "Amend".
Values & status: Approve needs the photo. Reject means the item will not be taken in GRN. Amend changes the QC result (to Match or Mismatch) with a reason. Amended to Match = approved and it goes to GRN.
Effects: The decision decides whether Store can GRN that item. Each action is written to the audit log.
Problems & fixes:
- "Attach the approval card with the sample photo" -> Approve needs a photo -> attach it first.
- "Nothing waiting for you" while a mismatch exists -> it belongs to another brand's merchant -> check the brand's Merchandiser / Junior Merchandiser in CDB.
Keywords: swatch approval, qc mismatch, material reject, shade match nahi, approval card, grn me nahi ja raha

## Merchant > Job Card Correction
Menu: Merchant > Job Card Correction
Who: module `merchant`, edit to correct; view to see the history.
Purpose: Change a saved, open job card: add or remove an item, or change norms, supplier, process, section, category or remark.
How to:
1. Pick the Job Card * (only open job cards of your brands are listed).
2. Edit the rows, or use "+ Add item" / × to remove.
3. Write the "Reason for correction *" and press "Save correction".
Values & status: Required = Norms × job card qty. Every change is logged as old → new, with the reason, who and when (history table below).
Effects: Reservations follow the new Required. Any increase is reserved from free stock. A changed item resets that line's PO raised to 0.
Problems & fixes:
- "... is already issued to this job card — it cannot be removed" -> issued items cannot be removed -> change their norms instead.
- "Write the reason for the correction." / "Nothing changed." -> add a reason, or make a change.
- "The same item is twice in the same section" -> remove the duplicate.
- Job card not in the list -> it is Closed, or not your brand.
Keywords: job card correction, jc change karna, item add karna jc me, norms change, supplier change jc

## Merchant > Sample Entry and Sample Tracker
Menu: Merchant > Sample Entry; Merchant > Sample Tracker (click a row to open the sample)
Who: module `merchant`; edit for Sample Entry and for changes on the sample page; view for the tracker.
Purpose: Enter samples for development and follow each one through the Sample Development FMS flow.
How to:
1. In Sample Entry, pick Brand *, Category *, Gender *. Then one row per sample: Article *, Colour *, Size *, Image. Press "Save".
2. In Sample Tracker, use the tabs Open / Delayed / Hold / Rejected / Completed / All, or search. "Export CSV" downloads the list.
3. On a sample, mark FMS steps done, change Remarks, use "Edit" (article/colour/size) or "Start now".
Values & status: One save = one batch (SB-0001) with one sample ID per row (SD-0001). Every sample of a batch starts its own flow at once (since 24-Dec-2026 there is no waiting for the batch's first sample). Older samples that still show "Waiting for SD-xxxx" can be started with "Start now". Remarks: Running, Hold, Rejected, Duplicate Entry (a reason is asked). Hold pauses the sample. Rejected and Duplicate Entry close it.
Effects: The FMS steps of the sample flow get planned times and doers.
Problems & fixes:
- "Already entered: ... press Save again to add anyway" -> the same brand + article + colour + size exists -> check first. Press Save again only if it is really new.
- Someone cannot see a sample -> brand scope: they are not Merchandiser / Junior Merchandiser of that brand in CDB -> map them in CDB.
- "No active Sample Development flow" -> the Admin must activate it in FMS Builder.
- An old sample is stuck on "Waiting for ..." -> it was made before 24-Dec-2026 under the old batch rule -> press "Start now" on that sample.
Keywords: sample entry, sample kaise dale, sample tracker, sample status, sample hold, sample nahi dikh raha, batch id

## Merchant > Article Master
Menu: Merchant > Article Master
Who: module `merchant`; view, edit to save the selling price.
Purpose: One row per brand + article: BOM version/status, selling price, COGS per pair, margin, orders, job cards, issued value, excess issuance and PPT status.
How to:
1. Search, or filter by brand. Click a row to open the details.
2. Type the "Selling price / pair" and press "Save".
Values & status: COGS / pair comes from the latest Final BOM (Norms × item price). Margin = selling price − COGS. Excess issuance = issued above the job card's required qty.
Effects: Saves sell_price on the article item.
Problems & fixes:
- Margin shows "needs a selling price and an approved BOM" -> enter the price, or get the BOM approved.
- COGS looks low / "item(s) without an approved price" -> some BOM items have no price yet.
Keywords: article master, cogs, margin, selling price, article ka cost, excess issue

## Merchant > CDB (Customer / Brand database, WhatsApp numbers)
Menu: Merchant > CDB
Who: module `masters`; view, edit to add or change.
Purpose: The brand master. It decides each brand's merchants (and so who sees which brand) and which WhatsApp numbers may ask for that brand's order status.
How to:
1. Fill Brand Name *, Contact Person, Merchandiser, Junior Merchandiser (pick from the doer list), Phone, and WhatsApp numbers (order status).
2. Press "Add Brand", or "Edit" then "Update".
Values & status: WhatsApp numbers are 10-digit mobiles, comma separated (a leading 91 / +91 / 0 is removed). The Customer ID is automatic (B001…).
Effects: Merchandiser / Junior Merchandiser drive brand scope on every merchant screen, the PPT task doer, the swatch approvers and the job card mail. Only the listed WhatsApp numbers can see the brand's order status on WhatsApp. Renaming a brand also renames it on its orders.
Changing a brand's Merchandiser / Junior Merchandiser moves that brand's open packaging-PPT upload tasks to the new person.
Problems & fixes:
- "Not a 10-digit mobile number" -> fix the number format.
- "This brand already exists." -> the name is already used.
- Delete button missing / "Brand has orders — cannot delete" -> a brand with orders cannot be deleted.
- A buyer cannot get order status on WhatsApp -> their number is not in the brand's WhatsApp numbers -> add it here.
Keywords: cdb, brand add kaise kare, customer master, merchandiser set karna, whatsapp number add, brand mapping

## Merchant > Lead
Menu: Merchant > Lead
Who: module `merchant`; view, edit to change status/owner or reply.
Purpose: Inquiries that come from the company website form, with replies, status, owner and notes.
How to:
1. Use the tabs New / Open / Won / Closed / All, or search. Press "Open" on a lead.
2. Set Status and Owner.
3. Write the Reply and press "Send mail", "Send on WhatsApp" (only if a mobile is given), or "Add as note".
Values & status: Status = New, Contacted, Quoted, Won, Closed. It changes only by the Status buttons. Every change is added to the conversation.
Effects: Mail and WhatsApp replies are logged on the lead.
Problems & fixes:
- "Write the note first." -> the reply box is empty.
- No WhatsApp button -> the lead has no mobile number.
Keywords: lead, inquiry, website inquiry, lead reply, lead status, enquiry follow up

## Merchant > Packaging PPT
Menu: Merchant > Packaging PPT
Who: module `merchant`; view, edit to upload, map or raise tasks.
Purpose: One packaging file per brand + article. A job card cannot be made without it.
How to:
1. Tabs: Uploaded / Missing (articles of open orders with no PPT).
2. Press "+ Upload PPT" (or "Upload" on a Missing row). Pick Brand *, Article *, File * (PPT, PPTX or PDF, up to 30 MB), then press "Upload".
3. "Replace" uploads a new version (old versions are kept). "Map" ticks other articles of the same brand that use the same PPT.
4. "Raise task" puts an upload task on the brand's merchant.
Values & status: Missing rows show the upload task as Pending or Late.
Effects: Uploading or mapping closes the article's upload task by itself. The PPT is mailed with the job card.
Problems & fixes:
- "Uploads work in cloud mode" / "Uploads are off in the demo" -> uploading is not possible in this mode.
- "No merchant is set for X in the CDB" -> set a Merchandiser for the brand in CDB.
- Job card says PPT missing even though a similar article has one -> map that PPT to this article with "Map".
Keywords: packaging ppt, ppt upload, ppt missing, packing file, job card ppt error

## Development > Item Creation
Menu: Development > Item Creation
Who: module `development`, edit to create. Deleting an item is Super Admin only.
Purpose: Create materials (the Item master) with a fixed name built from the item type + attributes, so the same item cannot be made twice.
How to:
1. Pick the Category *, then the Item Type *.
2. Fill the attributes one by one in sequence (the next one opens after the previous). Colours are picked from the colour grid ("Colour Matcher" helps match a swatch photo).
3. For a size-wise type (such as a sole), type the Size run (6-10 or 6,7,8; tick "half sizes" if needed). One item is made per size.
4. Attach the Photo * and set UOM, GST %, HSN, Rack No., Min Level.
5. Check GENERATED ITEM NAME and Item Code, then press "Create Item" / "Create N Items".
Values & status: Item Code is automatic: a category prefix + 4 digits (COM, CON, FAB, GRI, LEA, PAC, SIL, SOL, SYN; other categories use their first 3 letters). Values like NONE / NA / WITHOUT … stay out of the name. Price starts at 0.
Effects: The item appears in every item dropdown (BOM, Job Card, PO, etc.).
Problems & fixes:
- "Already exists: CODE" / button disabled -> the same type + attributes (or the same name) already exists -> use the existing item.
- "Attach the item photo first" -> no item is created without a photo.
- A category is missing from the list -> it has no item types yet -> the Super Admin adds them in IC CONFIGURATION.
- "Every size already exists" -> all sizes of that run are already made.
- An item is missing from the BOM / Job Card dropdown -> it was never created here -> create it first.
- "is used in: ... — it cannot be deleted" -> items used in a PO, GRN, BOM, job card etc. cannot be deleted.
Keywords: item creation, item kaise banaye, new material, item code, item dropdown me nahi hai, item type, attribute, sole size wise

## Development > BOM (make a BOM)
Menu: Development > BOM
Who: module `development`, edit (without edit, the screen goes to Created BOM).
Purpose: Make the Bill of Materials for a brand + article (+ style / colour). Job cards load it after approval.
How to:
1. Pick the Brand * (only brands with punched order lines that still have no BOM, within your brands). Then pick the Article Name * (Style, Colour, Gender, Category, Size Run and Last fill from the order).
2. Leave "Colour Wise" blank for one BOM for all colours.
3. Add the PRODUCT PHOTO (required) and a REMARK.
4. Fill the sheet like Excel: Process, Section, Category, Item Name, Norms, Supplier, Remark. Item Code, UOM, Price and Cost fill themselves. "Bulk Paste" and "Copy items from" an older BOM also work.
5. Press "Save BOM" (Ctrl+S). Unsaved work is kept: on return you get an "Unsaved BOM" bar with Restore / Discard.
Values & status: A new BOM is saved as Pending, version 1 (or +1 over earlier BOMs of the same brand + article + style + colour). It waits for the Development Head.
Effects: Goes to Created BOM for approval. A job card does not use it until it is Final.
Problems & fixes:
- Brand not in the list / "All BOMs made for this brand" -> every punched article of that brand already has a BOM (in any status) -> nothing to make. A BOM is needed only for punched order lines.
- "Add the product photo — a BOM is not saved without it" -> add the photo.
- "Process is required on every line" / "Section is required" -> fill them on every row.
- "Item not in its row's category" -> the item's category differs from the row's Category -> fix one of them.
- "Not in the Item master" -> pick the item from the list, or create it in Item Creation.
- "Supplier not in Vendors master" / "Duplicate Section + Item" -> pick a listed vendor / remove the duplicate.
Keywords: bom kaise banaye, bom banana, bill of material, bom save nahi ho raha, article bom me nahi dikh raha, norms

## Development > Created BOM (approve / reject, versions, status)
Menu: Development > Created BOM
Who: module `development`, view. Approve / Reject only for Admin / Super Admin or someone with the right "BOM approval (Development Head)" (`bom_approve`, edit) in Access. "Suppliers" needs `development` edit.
Purpose: See the BOMs, approve or reject them, change suppliers, print.
How to:
1. The list shows the latest version per brand + article + style + colour. Pending rows are yellow, Rejected rows are grey.
2. Development Head: press "Approve", or "Reject" (a reason is required), on the first row of the BOM.
3. "Suppliers" changes the supplier per item. "Print" prints the BOM.
4. "Amend" (Pending BOMs; the BOM approver or `development` edit): correct items, norms, price, supplier, add or take out lines in a popup, with a reason. The BOM stays Pending and every change is kept in its amend log and the audit. Then approve it.
5. "Approve" opens a box: "Confirm approve" approves at once; "✨ AI check" (users with AI access) has the AI compare the items and norms (not prices) with another colour of the same article and the ordered sizes, and list what looks wrong; then "Confirm approve" or "Amend". The AI only reads. A check costs a few paise.
Values & status: Pending (on save) -> Final (Approve: approved_by, approved_at are recorded) or Rejected (Reject: reason, rejected_by, rejected_at). Old BOMs with no status count as Final. Versions: a new BOM for the same brand + article + style + colour gets the next version number. A job card always takes the highest Final version of the matching BOM (brand, then colour, then style match).
Effects: Approve -> job cards load this BOM from now on. Suppliers -> the change also goes to every open job card of that article (same brand, and same colour if the BOM names one). Items changed on a job card are written back to the Final BOM (change log).
Problems & fixes:
- No Approve button -> the BOM is not Pending, or you lack the BOM approval right -> ask the Development Head, or the Admin to give the right in Access.
- "Only the Development Head can approve a BOM" -> same cause.
- Job card still loads the old version -> the new version is Pending or Rejected. Only Final BOMs load -> get it approved.
- A BOM was Rejected, how to remake it -> the article does not come back in the BOM form list (any saved BOM counts as made) and the code has no edit button for a rejected BOM -> ask the Super Admin.
Keywords: bom approve kaise kare, bom approval, bom amend, bom galat hai sahi kaise kare, ai check bom, bom cost, bom reject, bom final, bom pending, bom version, development head approval, supplier change bom

## Development > IC Configuration (categories, attributes, item types)
Menu: Operations > IC CONFIGURATION
Who: module `development` to view. Only the Super Admin can add or change categories, attributes and item types.
Purpose: Set up what Item Creation asks: per category, the attributes (in sequence) and the item types that use them.
How to:
1. Pick a category tab, or type in "New category" and press "Add Category".
2. Attributes: name, type (One value, Many values, Brand (CDB), Article (Articles master), Size L × W × H, Typed text, Yes / No), allowed values (comma separated), "Only when" (shown only when another attribute has a given value), optional. Use ↑ / ↓ to change the sequence, plus Edit / Delete.
3. Item Types: tick the attributes each type uses, and set UOM, HSN, GST %. Press "Add Type". "Order" sets the order of the parts in the item name.
Values & status: The item name = ITEM TYPE + attribute values in the type's order.
Effects: Changes how new item names are built in Item Creation.
Problems & fixes:
- "Only the Super Admin can change categories, attributes and item types." -> ask the Super Admin.
- An attribute value is missing in Item Creation -> add it to that attribute's Allowed Values here.
Keywords: ic configuration, item category, attribute add, item type add, item naming, value add karna dropdown me

## Purchase > Purchase Dashboard
Menu: Purchase > Purchase Dashboard
Who: Purchase module, view.
Purpose: One page of purchase numbers. Each tile opens the screen behind it.
How to:
1. Open Purchase > Purchase Dashboard.
2. Click a tile to open its list: Open PO value (Purchase Order), Waiting for approval (PO Approval), Overdue POs (PO Register), Followups due (Followup list), Items to order (Net Requirement), Received this month (GRN Register).
Values & status: Open PO value = pending qty x rate incl. GST on approved POs that are Open or Partial. Waiting for approval = POs with approval Pending (cancelled and rejected POs left out), plus the average hours from raise to approval over the last 90 days. Overdue = open POs whose Delivery Date is past. Followups due = open POs with no followup, or whose last "next followup" date is today or earlier. On-time delivery = share of GRNs in the last 90 days dated on or before the PO delivery date. Job cards short of material = job card lines where stock does not cover the balance, and how many of those have no PO.
Effects: Read only. Nothing is changed from here.
Remove an item while making a PO: press ✕ on its line — it is left out of this PO only and stays in the net requirement for a later PO; "Bring back" restores all removed lines.
Problems & fixes:
- "Waiting for approval count is high but I see nothing in PO Approval" -> the tile counts every Pending PO; PO Approval shows the same list, but the Approve button shows only to people allowed to approve -> ask an approver or Super Admin.
- "Received this month value looks low" -> it values only accepted GRN qty at the PO rate -> rejected qty is not counted.
Keywords: purchase dashboard, po summary, open po value, overdue po, followup due, on time delivery, purchase report, kitne po pending hai

## Purchase > PO Register
Menu: Purchase > PO Register
Who: Purchase module, view.
Purpose: Line-by-line list of all PO items with received, pending and days late. Use it to chase late deliveries.
How to:
1. Open Purchase > PO Register.
2. Filter with the search box (PO no / vendor / item), All vendors dropdown, Open / Late / Received / All tabs and the PO date from-to boxes.
3. Click the PO number to open it in Purchase Order.
4. Press Export CSV to download what is on screen.
Values & status: Status per line: Awaiting approval (PO approval Pending), Open, Partial (some received), Received, Received late (received after the Delivery Date), Short closed. Days Late = days past the Delivery Date, counted to today while open, or to the last GRN once received. Received = accepted qty from GRNs only.
Effects: Read only.
Problems & fixes:
- "Material came but Pending is not going down" -> Received is read from GRNs (accepted qty); a gate entry alone does not count, and rejected qty keeps the line open for a replacement -> finish invoice approval and the GRN in Store.
- "Line shows late in red" -> it is open and past the Delivery Date -> follow up with the vendor.
Keywords: po register, po list, pending po, late po, days late, po report export, po ka status, kitna maal aana baaki hai

## Purchase > Net Requirement
Menu: Purchase > Net Requirement
Who: Purchase module, view. + New PO needs Purchase edit. + Create Requirement needs Purchase edit or Store edit.
Purpose: What still has to be ordered, item by item, from open job cards, manual requirements and minimum levels.
How to:
1. Open Purchase > Net Requirement. Items to order are on top; the count shows "item(s) to order".
2. Read each row: Item Code, JC No, Brand, Article, Colour, Supplier, JC Balance, Total JC Requirement, Stock, Open PO, Min Level, Net Requirement.
3. Press + New PO to go straight to the PO form, or + Create Requirement for a need with no job card.
Values & status: Formula shown on screen: JC requirement - stock - open PO + min level. JC balance = required on the job card - net issued to it. Open PO counts POs that are not cancelled and not rejected, including POs still waiting for approval or sent for amendment. Job cards that are Closed, or whose order priority is Cancelled or On Hold, are left out. Quantities are whole numbers, rounded up. Supplier comes from the job card / BOM line; if none, from Sourcing.
Effects: This is the list the PO form uses. The vendor dropdown in Purchase Order lists only vendors who supply an item with net requirement above 0.
Problems & fixes:
- "Item not showing in Net Requirement" -> its job card is Closed, or the order is On Hold / Cancelled, or stock plus open POs already cover it, or it is fully issued -> check the job card and order priority, and Stock View.
- "Net requirement did not drop after I raised a PO" -> it drops as soon as the PO is saved (even while approval is pending); if it did not, the PO was rejected or cancelled -> check the PO status.
- "Requirement shows but no supplier" -> the job card line has no supplier and Sourcing has no row for the item -> set the supplier on the BOM / job card, or add a Sourcing row, or for manual requirements pick the vendor in Requirements.
Keywords: net requirement, kya order karna hai, material requirement, shortage, to order, jc requirement, min level, open po

## Purchase > Requirements
Menu: Purchase > Requirements
Who: Raise: Purchase edit or Store edit. Pick vendor: Purchase edit. Cancel: Purchase edit or the person who raised it.
Purpose: Ask Purchase to buy an item no job card needs (consumable, maintenance, packing, sample, stock, office, other).
How to:
1. Open Purchase > Requirements and press + Create Requirement.
2. Fill Item, Qty, Brand, Purpose, Required By (not in the past). Purchase users can also pick Vendor; otherwise leave it as "Purchase decides".
3. Press Save. A number like REQ-... is given.
4. Purchase picks the vendor from the Vendor dropdown in the row. The item then appears in Net Requirement for that vendor and in that vendor's PO.
Values & status: Open (no vendor) -> Vendor Assigned (vendor picked in the row) -> PO Raised (auto, when any PO for that item is saved) -> Received (auto, when the PO line's accepted qty covers it). Cancelled by the Cancel button (only while Open or Vendor Assigned). If the linked PO is rejected or cancelled, or the line is removed or short-closed without the goods, it goes back to Open / Vendor Assigned.
Effects: Adds to Net Requirement demand until received. Shows in PO Approval under "Demand from: Manual requirement".
Problems & fixes:
- "Create Requirement button not visible" -> no Purchase edit or Store edit access -> ask Super Admin to give access.
- "Cannot cancel requirement" -> a PO is already raised for it, or you are not Purchase and did not raise it -> ask Purchase.
- "Requirement not in New PO" -> no vendor picked yet -> pick the vendor in the Requirements row.
Keywords: requirement, manual requirement, consumable purchase, maintenance item, REQ number, item mangwana hai, purchase request, indent

## Purchase > Purchase Order (raise a PO)
Menu: Purchase > Purchase Order (also + New PO on Net Requirement)
Who: Purchase module, edit, to see + New PO and save.
Purpose: Raise a PO to a vendor for what the job cards and requirements still need.
How to:
1. Open Purchase > Purchase Order and press + New PO.
2. Pick Vendor. The list shows only vendors with net requirement, with item count. If the vendor's Address, State, GST No, Mobile No. or Email ID is missing, a popup asks for them first.
3. Lines fill by themselves, one line per job card per item; qty is calculated and cannot be typed. Rate is the approved item price and cannot be typed. If an item has no price, a price popup opens: enter the price and Send for approval.
4. Enter Expected delivery (not in the past) and Remarks. Fill Brand where it is blank (must be a brand from CDB). Remark per line is optional.
5. Press Save PO. You get a PO number and "approval pending".
Values & status: PO status (column PO Status): Pending Approval -> Open (approved, nothing received) -> Partial -> Received; or Short Closed, Cancelled, Rejected, Amend. Tabs: For approval, Open, Received, Rejected/Cancelled, All. GRN Status per line: Pending / Part received / Received (only after approval).
Effects: Saving a PO: approval request goes on WhatsApp to Purchase heads; a "Material inwarding for PO ..." task is made for the raiser for the expected date; open manual requirements for these items get linked (PO Raised); Net Requirement drops at once.
Verified vendor only: a PO is saved only when the vendor's Email and Mobile are both filled AND checked (a mail delivered with no bounce, and a WhatsApp delivered). If not, the vendor details popup opens with Check & Save; if either does not reach, it is not saved and no PO.
No-price items: in the Price missing popup press ✕ to remove items you do not want priced now. On save, items without an approved price are skipped from the PO (message lists them); they stay in the net requirement for a later PO.
Problems & fixes:
- "+ New PO button not visible" -> no Purchase edit access -> ask Super Admin.
- "Vendor not in dropdown" -> the vendor has no item with net requirement (not set as supplier on BOM / job card / Sourcing, or need is already covered) -> check Net Requirement; add the vendor in Vendors and as supplier.
- "Dropdown says No net requirement" -> nothing left to order -> nothing to do.
- "No price / PO cannot be saved" -> item has no approved price -> send price for approval; Super Admin approves in Price Approval, then save.
- "Brand error: select a Brand from the CDB list" -> brand on the line is not a CDB customer -> pick a brand from the list.
- "Qty is more than the net requirement" -> another PO or stock covered it meanwhile -> pick the vendor again to recalculate.
- "Expected delivery date is already past" -> enter a future date.
- "Vendor is not in the master" / "Add the vendor mobile or email" -> fix in Purchase > Vendors.
- "Identical PO was just created" -> double-click guard (same vendor and lines within 60 seconds) -> the first PO is saved; do not save again.
- "My PO number changed" -> another PO took the same number at the same time; the system gave the next number -> use the new number.
Keywords: po kaise banaye, new po, raise po, purchase order, po banana, vendor select, po save nahi ho raha, no price, expected delivery

## Purchase > PO Approval
Menu: Purchase > PO Approval
Who: Screen: Purchase module, view. Approve / Amend / Reject buttons: Admin role, or the "PO approval" right (module key approve, edit) in Access. Super Admin can always.
Purpose: Check and approve POs before they go to the vendor.
How to:
1. Open Purchase > PO Approval. The table "Waiting for your approval" lists Pending POs, oldest first.
2. Press View. The PO document shows, plus demand behind it (manual requirements, job card corrections in the last 30 days), MOQ log and amendment history.
3. Press Approve, or Amend / Reject, write the reason in the box, then Send for amendment / Reject PO. Print prints the PO.
Values & status: approval: Pending -> Approved (Approve) / Rejected (Reject PO, reason required) / Amend (Send for amendment). On Approve the system checks: every item has an approved price; Delivery Date is not past; PO qty is still needed (not covered by stock or another PO). Line rates are reset to the current approved item price.
Effects: On Approve: job card lines get "PO raised" qty added (for lines with a JC No); the vendor gets the PO PDF on WhatsApp; the raiser and Purchase staff are told; the inwarding task is kept in sync; PO becomes Open and can take gate entry / GRN. On Reject: nothing goes to the vendor and the qty comes back into Net Requirement.
Problems & fixes:
- "Approve button not showing" -> you lack the PO approval right, or you raised this PO, or you amended it, or the PO is above net requirement (MOQ, only Super Admin) -> another approver or Super Admin must approve.
- "No approved price - approve the price first" -> approve it in Purchase > Price Approval (Super Admin), then approve the PO.
- "Expected delivery date already past" -> press Amend and correct the date.
- "PO qty X but only Y is needed now" -> stock or another PO already covers it -> Amend to reduce or Reject.
- "A price revision is approved by the CEO" -> a PO that replaces another PO is approved only by Super Admin.
- "This PO is no longer waiting for approval" -> someone else already acted on it -> refresh.
Keywords: po approval, po approve kaise kare, approve button nahi dikh raha, po reject, pending approval, po pass karna

## Purchase > PO amendment
Menu: Purchase > PO Approval (Amend) and Purchase > Purchase Order (Edit)
Who: Amend: a PO approver. Edit: the person who pressed Amend, or Super Admin; Purchase edit is needed.
Purpose: Correct a PO (qty, items, date, remarks) before it is approved.
How to:
1. In PO Approval, View the PO, press Amend, write what to amend, press Send for amendment.
2. You are taken to Purchase Order with the PO open in Edit. The amendment note shows at the top.
3. Change lines (+ material to add, x to remove), Expected delivery or Remarks.
4. Press Save & send for approval.
Values & status: approval Pending -> Amend (Send for amendment) -> Pending again (Save & send for approval). PO Status shows "Amend" while it waits. PO Approval also lists these under "Sent back for amendment".
Effects: The saved amendment is recorded on the PO, WhatsApp approval request goes again, and the person who amended can no longer approve it.
Problems & fixes:
- "Edit button not showing on Amend PO" -> only the person who pressed Amend (or Super Admin) gets Edit -> ask that person.
- "I amended it, now I cannot approve" -> by rule the person who amends never approves -> another approver or Super Admin approves.
- "Qty more than net requirement" while editing -> amended qty cannot exceed current net requirement -> reduce it.
- "This PO is no longer open for amendment" -> it was already resent or decided -> refresh.
Keywords: po amend, po edit, po change, po galat ban gaya, amend po, sent back, po correction

## Purchase > PO cancel, short close and price change
Menu: Purchase > Purchase Order (Cancel / Short close buttons on the PO row)
Who: Purchase edit plus approver right (Admin role or PO approval right).
Purpose: Stop a PO, or close the small balance of a part-received PO.
How to:
1. Open Purchase > Purchase Order, find the PO.
2. Cancel (status Open, Pending Approval or Amend): press Cancel, write Reason, press Cancel PO.
3. Short close (status Partial): press Short close, check the Closing list, write Reason, press Short close.
Values & status: Cancel -> PO Status Cancelled. Short close -> the pending lines get closed; PO Status Short Closed. Short close is allowed only if pending is 1% of the line qty or less.
Effects: Cancel: the inwarding task is removed; if the PO was approved, the job card "PO raised" qty is reduced and you must inform the vendor yourself (no automatic message); qty comes back into Net Requirement. Short close: closed qty is not ordered again on this PO.
Problems & fixes:
- "Cancel / Short close button not visible" -> no approver right, or the status does not allow it (a PO with receipts cannot be cancelled; only Partial can be short closed), or a gate entry is waiting on this PO -> finish or correct the gate entry first.
- "Short close is allowed only when pending is 1% or less" -> too much still pending -> wait for delivery, or ask an approver to cancel and re-raise as per process.
- "Cannot cancel - material was borrowed against it" -> borrowed material must come back first.
- "How do I change the rate on an approved PO?" -> PO rate is not edited; price changes only through Stock View > Price, approved by Super Admin. New POs then use it.
Keywords: po cancel, po band karna, short close, po close, balance close, po rate change, price revise

## Purchase > Price Approval
Menu: Purchase > Price Approval
Who: Screen: Purchase module, view. Approve / Reject: Super Admin only. Asking for a price: Store edit or Purchase edit.
Purpose: The only way an item price is set or changed. POs always use the approved item price.
How to:
1. A price is asked from the PO form popup (item has no price) or from Stock View > Price. Enter New Price, press Send for approval.
2. Super Admin opens Purchase > Price Approval, tab Pending.
3. Press Approve or Reject per row, or tick rows and press Approve selected / Reject selected, or Approve all.
Values & status: status: Pending -> Approved / Rejected (Super Admin buttons). Type: New (item had no price) or Update. Change % shows the rise or fall. Only one pending request per item.
Effects: On Approve the item price changes; every BOM line of that item gets the new price and its COGS is recalculated. Existing POs are not changed (new POs use the new price; pending POs get the new rate when approved).
Problems & fixes:
- "Approve button not visible" -> only Super Admin approves prices.
- "Price field shows pending, cannot type" -> a request for that item is already pending -> wait for Super Admin.
- "Same as the current price" error -> enter a different price.
- "No access to ask for a price" -> needs Store edit or Purchase edit.
Keywords: price approval, rate approval, item price, no price, price update, rate kaise change kare, price pending

## Purchase > Invoice Approval
Menu: Purchase > Invoice Approval
Who: Screen: Purchase module, view. Approve / Amend / Hold / Reject: Admin role or "Invoice approval" right (module key inv_approve, edit), plus Purchase edit. Sample entries: only the person who asked for the sample (or Super Admin), who can open this screen even without Purchase access.
Purpose: Check the vendor invoice entered at the gate before the GRN is made.
How to:
1. Store makes the gate entry in Store > Inwarding (vendor, approved open PO, invoice no, date, qty, photo).
2. Open Purchase > Invoice Approval, press View.
3. Check the invoice photo and the vendor's open PO items.
4. Under GRN notes fill "Item name on invoice" and pick Item Code for each item (+ add item for more).
5. Press Approve. Or Amend (correct invoice no / date / qty yourself; it stays with you), Hold (reason), Reject (reason).
Values & status: inv_status: Pending -> Approved (Approve) / Hold (Put on Hold; stays in the list as On Hold) / Rejected (Reject Invoice; gate entry becomes Invoice Rejected). Amend keeps it with the approver for approval.
Effects: Approved -> ready for GRN, or QC check first if the entry has QC items (Store is told on WhatsApp). Rejected -> no GRN on it.
Problems & fixes:
- "Approve button missing / Only an invoice approver can approve" -> you need the Invoice approval right -> ask Super Admin.
- "You made this gate entry - someone else must approve" -> the person who made the gate entry cannot approve it.
- "Add the GRN note" error -> each note row needs invoice item name and item code.
- "Invoice already entered" at gate -> the same bill number exists (punctuation ignored) -> do not re-enter; correct the old entry.
- "PO not in gate entry list" -> only approved open POs show, and a PO with a gate entry still waiting for GRN cannot take another.
Keywords: invoice approval, bill approval, gate entry approve, invoice hold, invoice reject, grn note, bill pass karna

## Purchase > Vendors (master and GST check)
Menu: Purchase > Vendors
Who: Purchase module, view; edit to add / change and for GST buttons. GST buttons need cloud mode.
Purpose: Vendor master. A PO can be raised only to a vendor here.
How to:
1. Open Purchase > Vendors. Add or edit rows: Vendor Name, Address, GST No, State, Email ID, Mobile No., QC Report (Yes = gate entry needs QC No and QC report). Paste from a sheet is allowed.
2. + GST se vendor: type a GST No, press Look up; name, address, state come from the GST record; add email and mobile; Save vendor.
3. GST button on a row: fills address, state and PAN from the GST record. The name is never changed by itself.
4. Verify on GST: checks many vendors at once (each check costs a credit); choose to use the GST name or keep ours.
5. No GST No button: shows only vendors with no GST No.
Values & status: State is set from the first 2 digits of the GST No. PAN is taken from the GST No (locked). GST check column: the status from the GST record, or "not checked". Real Email / Real Mobile filled means a mock run is on and messages go to a test contact.
Effects: Vendor details are printed on the PO and used for WhatsApp. Renaming from the GST record also updates BOM / job card supplier and item vendor fields; old POs and GRNs keep the old name.
Verified column: Email ✓ / Mobile ✓ when checked. A new or changed email gets a short mail (kept only if it does not bounce); a new or changed mobile gets a WhatsApp (kept only if WhatsApp reports delivered, up to 45 s). Verify button re-checks a vendor's existing email and mobile. Only the server can mark them verified.
PIN code: the GST lookup now brings the PIN code (and the city), kept in the PIN column and added at the end of the address. "Fill PIN · N" looks up again the vendors checked before this (one GST credit each; the name is not changed).
From the GST portal only: a vendor is added only with "+ GST se vendor" (type the GST No; name, address, city, state and PIN come from the GST record and cannot be typed; only email and mobile are entered). In the sheet those columns are read-only; there is no Add row and no Paste. Address, City, State and PIN are separate columns. The vendor popup on a PO also fills them from the portal by the GST No.
Verify email & mobile · N (toolbar): checks every vendor that has both an email and a mobile and is not verified yet — 15 at a time, about a minute per 15. Verified email / mobile show green, not verified red (no separate Verified column).
⟳ Update all from GST · N (toolbar): name (optional), address, city, state, PIN and PAN of every vendor with a GST No from the GST portal; about 1 vendor a second, one GST credit each; keep the tab open. "Only not checked yet" does just the new ones.
Problems & fixes:
- "GST No error" -> must be 15 characters, right format and valid state code -> correct the number.
- "State does not match the GST No" -> choose the state that matches the first 2 digits.
- "Cannot delete vendor" -> vendor has POs.
- "GST not active / cancelled" message -> do not raise a new PO on that vendor.
- "GST buttons not visible" -> need Purchase edit and cloud mode.
Keywords: vendor add, new vendor, vendor master, supplier, gst check, gst verify, vendor gst, vendor kaise add kare

## Purchase > Vendor Requests
Menu: Purchase > Vendor Requests
Who: Purchase module, view; Purchase edit to Approve / Reject.
Purpose: Vendor registrations sent from the website, with documents.
How to:
1. Open Purchase > Vendor Requests, tab Pending.
2. Press Open. Check firm, owner, GST No, PAN, MSME, bank details. Open documents (PAN, GST certificate, MSME, cancelled cheque) with their buttons.
3. Press Approve -> add vendor, or Reject (reason required).
Values & status: status: Pending -> Approved (Approve -> add vendor) / Rejected (Reject).
Effects: Approve creates the vendor in Purchase > Vendors with address, GST, contacts, bank details and documents. If the name already exists, the last 4 GST digits are added to the name.
Problems & fixes:
- "A vendor with this GST No already exists" -> the vendor is already in Vendors -> reject the request or use the existing vendor.
- "Documents do not open" -> works only in cloud mode.
Keywords: vendor request, vendor registration, new vendor form, website vendor, vendor approve

## Purchase > PO and job cards (JC No on PO lines)
Menu: Purchase > Purchase Order, Merchant > Material Tracking
Who: Purchase module.
Purpose: How a PO is tied to job cards.
How to:
1. When you pick a vendor in + New PO, each item is split into one line per job card (Job Card column shows the JC No, article, colour). Needs from manual requirements or min level make a separate line with no job card.
2. The Purchase Order list shows "Job Card / Brand" per line.
Values & status: Job card line "PO raised" goes up by the line qty when the PO is approved, and comes down if an approved PO is cancelled. "To order" on the job card is what Material Tracking and Net Requirement still show.
Effects: Plan vs Actual "PO Raise" task per job card x item is done when POs for that job card cover the item.
Problems & fixes:
- "Job card still shows to order after PO" -> the PO is not approved yet ("PO raised" goes up only on approval), or it was rejected / cancelled -> get it approved.
- "PO line has no job card" -> that qty is from a manual requirement or min level -> normal.
Keywords: jc no on po, job card po, po raised, to order, material tracking, jc ke liye po

## Purchase > PO messages to vendor and staff (WhatsApp)
Menu: Operations > WhatsApp & Mail Log (to check what was sent)
Who: Sent automatically. The log needs Audit module access.
Purpose: Who gets told what about a PO.
How to:
1. No button needed; messages go on these events.
2. To check, open Operations > WhatsApp & Mail Log.
Values & status: PO saved or amended -> WhatsApp approval request to Purchase heads (price revision -> Super Admin). PO approved -> vendor gets the PO PDF on WhatsApp with total and delivery date; the raiser and Purchase staff are told. Gate entry -> Purchase heads told. Invoice approved with QC items -> Store told. A PO raised above requirement (MOQ) sends an alert email to the MOQ alert email set in Settings.
Effects: There is no automatic PO email to the vendor; the vendor gets the PO on WhatsApp at approval. Cancel does not message the vendor.
Problems & fixes:
- "Vendor did not get the PO" -> sent only after approval, to the vendor's Mobile No. in Vendors; if the screen showed "WhatsApp not sent", see the log -> fix the mobile number; Real Mobile filled means a mock run is on.
- "Works only online" -> messages go only in cloud mode.
Keywords: po whatsapp, vendor ko po bhejna, po pdf, po message, po email, whatsapp log, vendor ko po nahi gaya

## Purchase > Followups and inwarding task
Menu: Purchase > Purchase Dashboard > Followups due tile (Followup list); the task shows in My Tasks
Who: Purchase module; edit to save a followup.
Purpose: Chase open POs until material arrives.
How to:
1. Click Followups due on the Purchase Dashboard.
2. For a PO, type New Followup note and Next Date, press Save.
3. The "Material inwarding for PO ... (vendor)" task sits with the PO raiser; open it and click "see PO" to view pending items.
Values & status: Followup list shows only approved POs with pending qty, sorted by next followup date. The task is made when the PO is saved (if it has an expected date and pending qty), planned for the Expected delivery date, and moves if that date changes. It closes itself when everything is received, reopens if qty is pending again, and is removed if the PO is cancelled. Task Setup (admin only) can set a fixed or vendor-based doer for the Material Inwarding activity.
Effects: Followup note is saved on the PO and counted on the dashboard.
Problems & fixes:
- "Inwarding task still open" -> some qty is still pending (accepted GRN qty is less than PO qty) -> finish GRN, or get the balance short closed.
- "PO not in followup list" -> it is not approved, or nothing is pending.
- "Task went to the wrong person" -> doer is the PO raiser unless Task Setup sets another -> ask an admin to change it in Task Setup.
Keywords: followup, po followup, vendor followup, inwarding task, material inwarding, maal kab aayega, pending delivery

## store_prod.md > General rules
## Store > Inwarding (Gate Entry - Invoice)
Menu: Store > Inwarding
Who: Store module, view to open the screen, edit to see "+ Gate Entry" and save.
Purpose: Record vendor material arriving at the gate against an approved PO. Every gate entry reserves a GRN number at once.
How to:
1. Click "+ Gate Entry". Keep Bill Type = Invoice.
2. Pick Vendor * (only vendors with an open approved PO are listed), then PO Number *.
3. Type Invoice No *, Invoice Date *, Invoice Qty * (whole number, no decimals).
4. If the vendor is marked "QC required", also fill QC No * and attach QC Report *.
5. Attach Invoice Photo * (photo or PDF, max 1.5 MB for PDF). Add Remark if needed.
6. Click Save. The message shows the gate entry no (INW...) and the GRN No.
Values & status: Stage column in "Previous gate entry logs": Invoice Approval Pending (after Save) -> Approved / Invoice on Hold / Invoice Rejected (set by the invoice approver in Purchase > Invoice Approval) -> QC pending / Merchant approval pending (older QC flow) -> Ready for GRN -> GRN on hold - approval or GRN Done (set by GRN screen). Aging (Days) = days since the gate entry.
Effects: No stock change. Status = Pending GRN. WhatsApp "Gate entry" event. The invoice now waits in Purchase > Invoice Approval. The same person who made the gate entry cannot approve its invoice (only Super Admin can).
Problems & fixes:
- Vendor not in dropdown / "No open PO" -> list shows only vendors with a PO that is Approved, not cancelled, has pending qty, and has no other gate entry still waiting for GRN -> ask Purchase to approve the PO, or finish the GRN of the earlier gate entry on that PO first.
- "PO No already has a gate entry waiting for GRN" -> one PO takes only one open gate entry at a time -> complete the GRN of the earlier entry.
- "<bill no> is already entered as INW..." -> the same bill number (ignoring spaces, dashes, slashes) is blocked for any vendor unless the earlier one was Rejected; only exception is the same vendor on a different PO -> check the old entry; do not re-enter, get it corrected.
- "Qty must be a whole number" -> gate entry qty cannot have decimals -> enter whole qty.
- "QC No is required for this vendor" -> vendor master has QC required -> fill QC No and attach the QC report.
- Can't see "+ Gate Entry" button -> no Store edit access -> ask admin to give Store edit in Users & Access.
Keywords: gate entry kaise kare, inward entry, inwarding, material aaya, vendor dropdown mai nahi aa raha, PO nahi dikh raha, duplicate bill, bill number already entered, invoice entry, GRN number
Keywords: rules, access, scope, store_prod.md

## Store > Gate Entry - Sample
Menu: Store > Inwarding > "+ Gate Entry" > Bill Type = Sample
Who: Store module edit to enter. Approval: only the person named in "Sample asked for by" (or Super Admin).
Purpose: Take in a sample that came without a PO.
How to:
1. Click "+ Gate Entry", select Sample.
2. Pick Vendor * (all vendors are listed), Sample No *, Sample Date *, Sample Qty *.
3. Pick Sample asked for by * (the person who asked for it) and Sample of item * (item master).
4. Attach Sample Photo *, click Save.
Values & status: Invoice Approval Pending -> the requester approves or rejects it from Home card "Samples waiting for your approval" or Purchase > Invoice Approval -> Ready for GRN -> GRN.
Effects: A task "Approve sample - ..." goes to the requester. On approve/reject the task closes by itself. Stock comes only after GRN.
Problems & fixes:
- "Only <name>, who asked for this sample, can act on it" -> sample approval is the requester's alone -> ask that person (or Super Admin).
- Sample item not in list -> item not created in item master -> create the item first (Development > Item Creation).
Keywords: sample entry, sample aaya, sample gate entry, sample approve kaun karega, bina PO ka material

## Store > Gate Entry - Fill from bill (AI)
Menu: Store > Inwarding > "+ Gate Entry" (Bill Type = Invoice)
Who: Store edit plus AI access (Super Admin ticks users in Ask Nexus > AI access). Super Admin always has it.
Purpose: Read the attached bill and fill the gate entry form.
How to:
1. Attach the invoice photo/PDF first.
2. Click "Fill from bill (AI)". If the read is poor, click "Read again (better)".
3. Check every field, then Save.
Values & status: Fills Invoice No, Invoice Date (if clear), Invoice Qty (sum of bill line qtys). Vendor is matched by GSTIN, then by name, and only if that vendor has an open PO. PO is filled if the PO no on the bill matches, or if the vendor has only one open PO. Unclear fields are listed under "Not clear on the bill".
Effects: Only fills the form; nothing is saved until you click Save.
Problems & fixes:
- Button not visible -> user not in AI access list, or Bill Type is not Invoice -> ask Super Admin.
- Button greyed -> no photo attached -> attach the bill first.
- Vendor not filled -> GSTIN/name not matching vendor master, or vendor has no open PO -> select vendor by hand; check vendor GSTIN in master.
Keywords: AI se bill bharo, fill from bill, bill scan, invoice read, auto fill gate entry

## Store > QC Check
Menu: Store > QC Check
Who: Store module; edit to mark Match/Mismatch.
Purpose: Shows items waiting for QC on approved gate entries (older flow) and the "Recent QC results". New QC is done item-wise inside the GRN item dialog.
How to:
1. For a pending row, attach the material photo, then click Match, or click Mismatch.
2. For QC inside GRN: when adding an item of a QC category (Settings QC categories, default Silicon, Fabric, Synthetic) pick Match (material photo * required: item next to its approved swatch) or Mismatch (write "What is wrong").
Values & status: Result Match / Mismatch. Mismatch goes to the brand's merchant (Merchant > Swatch Approval): Approved, Rejected, or amended to Match.
Effects: Mismatch sends WhatsApp "QC mismatch". A GRN with a mismatch line is put on hold; if the merchant rejects, the whole qty of that item becomes rejected (goes to rejection stock), nothing of it enters stock.
Problems & fixes:
- "Attach the material photo to pass QC" -> Match needs a photo -> attach it.
- GRN stuck "item(s) with merchant (QC mismatch)" -> merchant has not decided -> ask the merchant to approve/reject in Merchant > Swatch Approval.
Keywords: QC kaise kare, swatch match, QC mismatch, quality check, merchant approval pending

## Store > GRN
Menu: Store > GRN
Who: Store module edit to save. Invoice must be approved first (Purchase > Invoice Approval).
Purpose: Count what really arrived against the invoice and put good material into stock.
How to:
1. Vendor Name * (only vendors with an invoice Ready for GRN), then Invoice No *.
2. Pick Item * one by one. In the dialog enter Invoice Qty * (as on the bill) and Received Qty * (physically counted), and QC result if the item is a QC category. Click Add. The qty is shared over all open POs of the vendor for that item (borrow repayment first, then the job card that runs first, then the PO on the gate entry, then the older PO).
3. In the table enter Reject qty if any (then Reject Reason * appears) and Rack.
4. Grand Total must equal the gate-entry Invoice Qty. Then click "Save GRN" (or "Submit for approval" when a line needs approval).
Values & status: per line Short = Invoice - Received; Excess = received above all PO pending (needs approval); No invoice = received above invoice; GRN Qty = good qty into stock; Total = GRN + Reject + Short + Excess. Gate entry becomes GRN Done, or GRN Hold if any line has QC Mismatch or Excess.
Effects (when released): stock += GRN Qty (+ approved excess); rejected and "no invoice" qty go to Rejection Stock; PO received/rejected qty updated; qty bought for a job card is reserved for it; open borrows on that PO are repaid first; tasks: Debit Note (reject/short, Accounts), RTV (reject or no-invoice, Store), Tally Entry (Accounts); WhatsApp "GRN"; GRN report prints.
Problems & fixes:
- Vendor not in GRN dropdown / "Nothing ready for GRN" -> invoice not approved yet, on hold, or older QC pending -> get Purchase to approve in Invoice Approval.
- Save button disabled -> Grand Total not equal to Invoice Qty, or Reject more than qty received against PO -> fix Invoice/Received/Reject qty.
- "Quantities must be whole numbers" -> no decimals in GRN -> correct qty.
- "Nothing pending for <item>" / item missing -> no open PO line pending for that item -> check PO with Purchase (PO short closed or fully received).
- "This invoice already has a GRN" -> one GRN per gate entry -> check GRN Register.
- Received more than invoice popup -> extra has no invoice, not added to stock, kept in Rejection RTV stock -> confirm only if true.
- Stock not increased after GRN -> GRN is on hold (QC mismatch or excess) -> see "GRNs on hold" list and get approvals.
Keywords: GRN kaise kare, grn save nahi ho raha, total match nahi, short qty, excess material, reject qty, GRN hold, stock nahi badha

## Store > GRN on hold and Excess approval
Menu: Store > GRN ("GRNs on hold" list); approval screen opens from Home / task link (excess approval)
Who: Excess decision needs the "Excess material approval" right (Approvals > excess, edit) or Admin role. The person who made the GRN cannot decide its excess (except Super Admin).
Purpose: Decide extra material received above PO pending before the GRN becomes final.
How to:
1. Approver opens Excess approvals and clicks Accept or Reject per line (Amend can only reduce excess; the reduced part goes to rejected).
2. If sent back to Store as Amend, Store corrects in GRN Register via the correct-excess dialog ("Resend for approval").
Values & status: excess_status Pending -> Approved / Rejected (/ Amend). QC mismatch is decided by merchant first, then excess.
Effects: When nothing is pending, the GRN is released automatically (stock, PO, tasks as in GRN). Accepted excess adds to stock; rejected excess goes to "Excess RTV stock". An email goes to the excess alert address in Settings and WhatsApp "Excess approval".
Problems & fixes:
- "GRN report is available after the approvals" -> print blocked while on hold -> finish approvals.
- "You made this GRN - someone else must decide the excess" -> self approval blocked -> another approver must do it.
Keywords: excess approval, extra material aaya, GRN hold kyu hai, grn report print nahi ho raha

## Store > GRN Register
Menu: Store > GRN Register
Who: Store module view.
Purpose: List of all GRN lines: GRN No, Inward, PO, Vendor, Invoice, Item, Job Card, Invoice/Received/Short/Reject/GRN/Excess qty, Excess Status, Rack, By, Report.
How to:
1. Find the GRN and use the Report button to print (only when no approval is pending).
Values & status: Excess Status Pending / Approved / Rejected / Amend.
Effects: Read only (except Store correcting an excess sent back as Amend).
Problems & fixes:
- Report not printing -> GRN on hold or excess pending; or browser blocks pop-ups -> finish approvals / allow pop-ups.
Keywords: grn register, grn list, purana grn, grn print, grn report

## Store > Issuance (issue against Requisition Slip)
Menu: Store > Issuance (tabs: Issuance, Issue Approvals, Material Return, Line Rejection, Issue Register)
Who: Store edit to issue. Approve needs "Requisition issue approval (Store Incharge)" right (issue_approve edit) or Admin role.
Purpose: Issue material to production against an open requisition slip, with a second-person approval.
How to:
1. Tab Issuance: pick Requisition Slip *, Issued To *, Issue Type * (Regular/Sample).
2. Per item check RESERVED STOCK and OPEN STOCK, pick Issue Source (Auto / Reserved / Open), enter Issue Qty.
3. If Issue Qty is less than Req Qty, choose "If short, why": Stock not found / Rest tomorrow / Material damaged.
4. Click Issue. Lines go to Issue Approvals.
5. Store Incharge: tab Issue Approvals > Approve, Amend (only reduce qty), or Reject (reason).
Values & status: Issue: Pending -> Approved / Rejected / Amend. Slip: Pending -> Part Sent / Sent for Approval -> Part Issued / Issued; Rejected via "Reject slip".
Effects: Stock goes down only on Approve. Reserved qty (for that job card) is used up first unless source = Open. Short reason "Stock not found" raises a minus Stock Adjustment for the gap; "Rest tomorrow" makes an "Issue balance" task for Store.
Problems & fixes:
- "stock is only X" -> qty more than available in chosen source -> change source to Auto or reduce qty.
- "less than asked - say why" -> short issue needs a reason -> pick a reason.
- Approve says "Stock is now only X" -> stock changed since issue -> Amend qty or Reject.
- "You entered ISS... - someone else must approve it" -> self approval blocked -> another Store Incharge approves.
- "Only the Store Incharge can approve an issue" -> missing issue_approve right -> ask admin.
- Slip not in dropdown -> slip already Issued/Rejected/Closed -> check Requisition Slip list.
Keywords: issue kaise kare, material issue, issue approval, store incharge approve, short issue, stock nahi hai, requisition issue, issue blocked

## Store > Material Return and Line Rejection
Menu: Store > Issuance > Material Return / Line Rejection tabs; Store > Rejection Stock (Write off)
Who: Store edit to enter; approval in Issue Approvals (issue_approve right).
Purpose: Take back unused material from a job card, or record material rejected on the line.
How to:
1. Material Return: Job Card *, Material *, Return Qty *, Returned By *, click "Return to stock".
2. Line Rejection: Job Card *, Material *, Rejected Qty *, Reason, Condition (Used - not returnable / Unused - back to vendor; vendor needed for Unused), click "Save line rejection".
3. Store Incharge approves in Issue Approvals.
Values & status: Pending -> Approved / Rejected / Amend.
Effects: Return adds stock on approval. Line rejection moves qty to Rejection Stock (Unused = returnable to vendor, Used = write-off). Qty can never exceed net issued to that job card.
Problems & fixes:
- "Net issued to JC is only X" -> returning/rejecting more than issued -> check issue register for that JC.
Keywords: material wapas, return to stock, line rejection, production mai reject, kharab material

## Store > Stock View (stock, free stock, reserved)
Menu: Store > Stock View
Who: Store module view.
Purpose: Current good stock of every item, with min level and "Below min" flag. Export CSV button.
How to:
1. Search/filter the table; red rows are below min level.
Values & status: Stock = approved Opening Stock + approved Stock Adjustments + released GRN qty (+ approved excess) - approved issues + approved returns. Pending entries do not count. Reserved = qty held for a job card; Open stock = Stock - reserved (shown in Issuance). Free stock (used in requisition and kits) = Stock - open slips not yet issued - pending minus adjustments - approved kits/locked qty.
Effects: Read only.
Search bar on top: type any part of the item code, name, category, item type, rack or UOM (several words narrow it down); the count shows how many items match.
Problems & fixes:
- Stock galat / not matching -> something still pending (GRN on hold, opening stock or adjustment not approved, issue approved but not physically given) -> check those screens; to correct, raise a Stock Adjustment (never type over stock).
- Stock is there but requisition says no stock -> free stock is lower because of open slips, pending minus adjustments or locked kits -> check Kits > Reserved stock and open slips.
Keywords: stock kitna hai, stock view, free stock, reserved stock, stock galat hai, stock match nahi, min level

## Store > Opening Stock
Menu: Store > Opening Stock
Who: Store edit to add/upload. Approve: PO approval right ("approve") or Admin / Super Admin.
Purpose: Enter stock that was in the godown before Nexus. One entry per item.
How to:
1. Type item name/code, Qty, Rack, Date, click Add. Or click "CSV template", fill Item Code, Qty, Rack, Date, then "Upload CSV" and "Save N row(s)".
2. Approver clicks Approve / Reject, or "Approve all".
Values & status: Pending -> Approved / Rejected. Rate is taken from the item's approved price. Your own Pending entry can be deleted by you.
Effects: Adds to stock only when Approved.
Approve together: tick the pending rows (or the header box for all) → Approve selected (N) / Reject selected, as in Price Approval. Approvers: Super Admin, the usual approvers, and users the Super Admin ticks in 👥 Approvers (now Neeraj Bisht) — these may approve their own entries too.
Problems & fixes:
- "already has opening stock" -> only one live entry per item -> use Stock Adjustment for changes.
- "You entered OPS... - someone else must approve it" -> self approval blocked.
- CSV rows with errors -> item code not in Items, qty 0, bad date, or item twice -> fix those rows.
Keywords: opening stock, purana stock dalna, stock upload csv, opening stock approve

## Store > Stock Adjustment
Menu: Store > Stock Adjustment
Who: Store edit to raise. Approve: Store head = issue approval right (issue_approve) or Admin. After 4 hours a pending one also shows on Super Admin Home.
Purpose: The only way to correct stock, with a reason and approval.
How to:
1. Click "+ Adjustment", pick Item * (Stock now is shown), Change * (minus to reduce, plus to add), Reason *.
2. Click "Raise for approval". Approver clicks Approve or Reject (reason).
Values & status: Pending (Late after 4 h) -> Approved / Rejected. "From" shows Manual, Issue (short issue "Stock not found") or Kit (kit shortfall).
Effects: Stock changes only on Approve. A pending minus is held back from free stock straight away. A task "Approve stock adjustment" is created and closes itself on decision.
Problems & fixes:
- "would take the stock below zero" -> reduction bigger than stock minus pending -> check qty.
- "You raised this adjustment - someone else must approve it" -> self approval blocked.
Keywords: stock adjustment, stock sahi karna, stock kam karna, stock badhana, adjustment approve

## Store > Rejection Stock and RTV
Menu: Store > Rejection Stock; Store > RTV
Who: Store module; edit to create RTV / write off. Write-off approval in Issue Approvals.
Purpose: See rejected material and send it back to the vendor with an NRGP.
How to:
1. Rejection Stock shows GRN rejection, Line rejection (Unused returnable / Used not returnable) and Excess RTV stock.
2. Used qty: click "Write off", enter qty and remark; it goes for approval.
3. RTV: click "New RTV", pick Vendor *, Reason, Vehicle No, Driver Name, Remarks, set Return Qty per row, click "Create RTV & Generate NRGP". NRGP prints.
Values & status: NRGP number per RTV line.
Effects: RTV reduces the matching rejection bucket (GRN reject, excess, or line). Good stock is not touched.
Problems & fixes:
- Vendor not in RTV list / "No rejection stock" -> nothing rejected left for that vendor (GRN must be released) -> check Rejection Stock.
- "cannot return more than the rejected qty" -> reduce Return Qty.
Keywords: RTV kaise kare, vendor ko maal wapas, NRGP, rejection stock, reject material return, write off

## Store > RGP (Returnable Gate Pass)
Menu: Store > RGP; gate side in Store > Inwarding > "+ Gate Entry" > Bill Type = RGP
Who: Store edit. Close/Cancel needs PO approval right or Admin.
Purpose: Send material out to a vendor and receive it back against the same RGP.
How to:
1. RGP screen: "+ New RGP", Vendor *, Purpose *, Expected Return Date * (not past), items from item master with whole Qty, click "Create RGP" (prints).
2. Gate: Inwarding > Gate Entry > RGP > "RGP going out" > Verified.
3. When it comes back: select RGP No *, Challan No *, Challan Date *, Received now per item, "Save RGP In". No invoice approval; do the GRN next.
Values & status: Gate Pending -> Out -> Back - GRN pending -> Partly Received -> Received; or Closed / Cancelled (with reason).
Effects: RGP itself does not change stock; the GRN on return adds stock. Overdue RGP raises an "RGP Return" task.
Problems & fixes:
- RGP not in "coming back" list -> not Verified at gate yet, or already has material waiting for GRN -> verify / finish GRN.
- "Material is at the gate / GRN - finish the GRN first" when closing -> complete GRN then close.
- Item not in list -> create it in item master first.
Keywords: RGP kaise banaye, returnable gate pass, job work material bahar bhejna, RGP wapas aaya, challan

## Production > Requisition Slip
Menu: Production > Requisition Slip
Who: Production module edit.
Purpose: Production asks Store for material for a job card process, or for consumables for a department.
How to:
1. Click "New requisition". Method *: Job Card or Consumable Items.
2. Job Card: pick Job Card *, Process *, Line *, Picker Name *. Rows show Req Qty, Stock (free), Coverage. Enter Requisition Qty or click "Fill All Pending Qty".
3. Consumables: Department *, Process *, Line *, Picker Name *, add items and qty.
4. Click "Generate Requisition Slip".
Values & status: Pending -> Part Sent / Sent for Approval -> Part Issued / Issued; Rejected by Store.
Effects: Slip qty is held from free stock until issued. WhatsApp "Requisition" to Store with Issuance link.
Problems & fixes:
- "REQ... has been pending for 24h - Store must issue or reject it first" -> any slip pending over 24 h blocks new slips (except approvers) -> ask Store to issue/reject it.
- "This process has kit KIT... - BOM items go out with the kit" -> process has a kit -> issue the kit from Kits.
- Qty box disabled / "no stock" -> free stock is 0 -> check Stock View, MRS, open POs.
- "Nothing pending for this Job Card" -> already issued or on open slips.
Keywords: requisition kaise banaye, material mangna, req slip, slip blocked 24 hour, picker name, consumable requisition

## Production > Kits (kit per process, reserve, borrow)
Menu: Production > Kits (tabs: Kits, Reserve, Kit status, Reserved stock, Borrow log)
Who: Production edit (PPC) makes and approves kits; Store edit builds and issues (Store can open this screen too). Break kit / borrow: Planning or PPC Head/Manager/Incharge, or Admin.
Purpose: One kit per job card per process; an approved kit locks the material for that job card.
How to:
1. PPC: "+ Digital kit", Job card *, Process *, enter Kit qty, "Make digital kit". Made only when full material of that process is in free stock.
2. Store: Built. PPC: Approve (enter found qty per item) or Send back.
3. Store: Issue (Line, Picker name *), "Issue the kit".
4. Reserve tab: Reserve locks a job card's material; takes free stock first, then may borrow from job cards planned later.
Values & status: Planned -> Built -> Approved (locked) -> Issued; Broken (with reason) or Released (job card closed/cancelled).
Effects: A PPC task "Make the digital kit" comes 7 days before the process date. Make -> Store task "Build kit"; Built -> PPC task "Approve kit". Found less than planned -> minus Stock Adjustment. Issue creates approved issue lines (stock goes down). Broken/released approved kit -> Store task "Return kit to stock".
Problems & fixes:
- "Kit pending - not enough in stock: ... short" -> full process material not in free stock -> wait for GRN / raise PO.
- "This process already has kit" -> one live kit per process.
- "Only the Planning Head can break a kit" -> role needed.
- Borrow not possible -> borrower needs its own approved PO pending; only later-planned job cards lend; not from locked stock; not when lender kit is at/above Settings % (default 40) -> see reasons in Reserve dialog.
Keywords: kit kaise banaye, kit approve, kit issue, kit short, reserve material, lock material, borrow material dusre JC se

## Production > Production Report
Menu: Production > Production Report (tabs: RFD Handover, Stage-wise Report)
Who: Production module edit.
Purpose: Record pairs produced per stage and size; RFD Handover sends finished goods to Dispatch.
How to:
1. Stage-wise Report > "Production report": Job Card * (only open job cards with approved material issue), Stage *, qty per size, Remark, "Save report".
2. RFD Handover tab: fill rows per size; Dispatch marks them received.
Values & status: Stages from Settings stage list; a stage cannot exceed what the previous stage produced for that size.
Effects: Saves PRD record; feeds Planning & DPR. 
Problems & fixes:
- "is not an open job card with material issued" -> no approved issue yet -> issue material first.
- "Size X: only N can be reported at <stage>" -> previous stage has not produced that much -> report previous stage first.
Keywords: production report, DPR entry, kitna bana, stage wise production, RFD handover

## Production > Planning & DPR, Production Plan, MRS
Menu: Production > Planning & DPR; Production > Production Plan; Production > MRS
Who: Production module (edit to plan/type).
Purpose: Planning & DPR sets Planned Dispatch Date per job card and shows daily status. Production Plan is the planning workbook (department sheets, Weekly Plan, Daily Actual, Summary, Tracker; saves automatically). MRS shows per item: Total JC Requirement, Stock, Open PO, Min Level, Net Requirement; click a row for POs and job cards.
How to:
1. Planning & DPR: "+ Production Plan", Job Card *, Planned Dispatch Date * (not past), Remark, Submit. Revise later with a reason.
Values & status: DPR overall: On Track / At Risk (within 3 days and not produced, item with no PO, or material awaited within 7 days) / Late (past date) / Dispatched. Material: No BOM / Issued / Arrived / Awaited.
Effects: When all job cards of an order are planned, the O2D step "Planned Dispatch Date" closes itself.
Problems & fixes:
- Job card not in plan list -> already planned or closed.
- Production Plan sheet not taking typing -> no Production edit access.
Keywords: production plan, dispatch date, DPR, at risk, MRS, net requirement, kitna material chahiye

## Production > Line Plan (not in the menu)
Menu: not in the menu; opened by a link to #/lineplan. Production Lines are set in Operations > Settings > Production Lines.
Who: module `production`, view; edit to plan and enter production.
Purpose: Plan job cards on production lines by day and enter what each line made.
How to:
1. Tab "1 · Plan": put job cards on a line for a date (job card, line, pairs). Click a card to change or Remove it.
2. Tab "2 · Daily": pick the day; for each planned job card type the good pairs made and the rejected pairs, then Save for that line.
3. If something ran that was not planned, use "Ran something else" and pick its own plan so it is not run twice.
4. A plan that did not fully run can be moved to another day / line ("Move to another day").
5. Tabs "3 · Summary", "4 · Tracker" and the closing report show plan vs made, per line and per job card.
Values & status: a plan card is done, part, moved, missed (day passed with nothing made) or short (kit short). Made less than planned or any rejection needs a reason.
Effects: daily entries feed the summary, the tracker and the order closing report.
Problems & fixes:
- "Remove" refused -> production is already entered against that plan -> change the quantity instead.
- Save refused on a row -> made less than planned or rejected pairs without a reason -> write the reason.
Keywords: line plan, line wise plan, daily production entry, made pairs, rejection entry, plan move, production line

## Production > Production Tracker (not in the menu)
Menu: not in the menu; opened by a link to #/prodtracker.
Who: module `production`, view.
Purpose: One row per open order (job card) with the status, planned and actual time of its Material, Production and QC FMS steps and the current step.
How to:
1. Open the screen; click a row to open that order.
Values & status: each step shows its FMS status (Pending / Late / Done / N/A), Planned and Actual, the same as the FMS Tracker.
Effects: read only.
Problems & fixes:
- An order is missing -> only open orders with an FMS flow are listed.
Keywords: production tracker, order production status, material production qc status

## Operations > Form Builder
Menu: Operations > Form Builder
Who: module `checklist`; Edit (or Super Admin) to design forms; anyone with view sees the forms and responses.
Purpose: Design forms like a Google Form and attach one to a checklist task; the doer finishes that task by filling and submitting the form.
How to:
1. Press "+ New form", type the form title and description.
2. Add questions with the Add buttons: Short answer, Paragraph, Number (with Min / Max), Date, Time, Dropdown, Multiple choice, Checkboxes, Yes / No, Rating (1–5), Photo, File (PDF), Section heading.
3. For each question: the text, help text, Required tick, options (one per line for Dropdown / Multiple choice / Checkboxes). "Show only if" shows a question only when an earlier Dropdown / Multiple choice / Yes-No / Checkbox answer is a chosen value.
4. Move questions with ↑ ↓, Duplicate or Delete them, use Preview to try the form, then Save form.
4b. Width: Full / Half (2 in a row) / Third (3 in a row). "Job card" question: type or pick a job card, it must exist. "Total check": tick Number questions to add up and the Number they must equal (e.g. Pass + Rework + Reject = Inspected); it shows the live total and the form will not submit until it matches. "Show only if" can be "is" or "is not".
5. In Task > Checklist, when adding a task pick "Form to fill" (or Edit an existing task and pick it).
6. Responses tab: pick the form; one row per submission, one column per question; Export CSV. Photos / files open from their cell.
Values & status: a form is Active or Off (Turn off hides it from new tasks; old responses stay). A response keeps who submitted it, when, the task and the task date.
Effects: when the doer presses Done on a task that has a form, the form opens instead of the usual remark/photo box; Submit saves the response and marks that day of the task done (remark "Form submitted"). Required questions and Min / Max are checked before it submits; hidden questions are skipped.
Problems & fixes:
- "The form of this task was removed" -> the form was deleted -> Admin / MIS edits the task and picks another form.
- Submit does nothing / shows "Answer: …" -> a required question is empty -> fill it.
- A question does not appear -> it has "Show only if" and the earlier answer does not match.
- Form not in the "Form to fill" list -> the form is turned off -> Turn on in Form Builder.
Keywords: form builder, form banana, google form, checklist form, form fill karke done, form responses, form ka data, survey, inspection form

## Ask Nexus popup and the two phone apps
Menu: the blue "Ask Nexus" button (bottom right, for AI users)
Who: users ticked for AI by the Super Admin.
Purpose: the AI chat window; the button and the window can be dragged anywhere so they do not hide the screen behind.
How to:
1. Hold the Ask Nexus button (or the chat window's top bar) and drag it; the place is remembered on that device.
2. Install apps: the full ERP (index.html) installs as "Nexus 2.0"; the task app (app.html) installs as "Nexus Tasks". They are separate apps.
Problems & fixes:
- The full Nexus link opens the task app on the phone -> old install of Nexus Tasks; open Nexus Tasks once (it updates itself within a day) or uninstall and reinstall it.
Keywords: ask nexus move, drag popup, popup chhupa raha hai, nexus app install, task app, alag app

## Accounts > Tally Sync
Menu: Accounts > Tally Sync
Who: module `accounts`; Edit (or Super Admin) sends; Super Admin sets ⚙ Settings.
Purpose: A final GRN becomes a Purchase voucher (item invoice) in TallyPrime — vendor ledger, items with qty and PO rate, Input CGST/SGST or IGST — without typing it in Tally.
How to:
1. On the computer where TallyPrime runs, turn on Tally's server once: F1 > Settings > Connectivity > Client/Server configuration > TallyPrime acts as Both, Port 9000; restart Tally. Check http://localhost:9000 shows "TallyPrime Server is Running".
2. Open Nexus in Chrome on that same computer, Accounts > Tally Sync, tick "This computer has Tally".
3. Pending tab lists final GRNs not yet in Tally with taxable, GST and total. Press Send to Tally (or Send all pending).
4. Check the voucher in Tally > Day Book. Masters missing in Tally (unit, stock item, vendor ledger, Purchase and GST ledgers) are created first; existing masters are never changed.
5. XML button downloads two files for Tally Import (Masters first, then Transactions) when sending directly is not possible.
6. ⚙ Settings (Super Admin): Tally address, company name, ledger names, Educational mode (test Tally takes only the 1st/2nd/31st, so the voucher is dated the 1st and the real date goes in the narration), Auto-send when a GRN is final.
Values & status: Pending / Sent (with time, who and how many times). Amount = accepted qty (+ approved excess) × PO rate; GST from the PO line; IGST when the vendor state differs from the company GSTIN state, else CGST + SGST half each. Voucher number = GRN No, reference = invoice no., REMOTEID nexus-grn-<id>.
Effects: Sending closes the Accounts task "Tally Entry — GRN …". Nexus cannot read Tally's reply (browser rule), so "Sent" means Tally took the request — confirm in Day Book.
Problems & fixes:
- "Tally not reachable" -> TallyPrime is closed or the server is off, or this is not the Tally computer -> open Tally, check http://localhost:9000.
- Voucher not in Day Book -> wrong company open in Tally, or a ledger / item name clash -> open the right company; in Educational mode look on the 1st of the month.
- Red reason in the Tally column (no rate / no GST No / no accepted qty) -> fix the PO rate or vendor GST No first.
- Sent twice by mistake -> delete the extra voucher in Tally.
Keywords: tally, tally prime, purchase voucher, tally entry, tally sync, grn tally, tally mein daalna, xml import

## Accounts > Purchase Bills from Gate Entry (invoice read at the gate)
Menu: Store > Inwarding (+ Gate Entry) makes it; Accounts > Purchase Bills shows it
Who: anyone who saves a gate entry (Store edit) — no AI tick needed for this (it uses its own Edge Function, nx-bill, which only reads the file sent); Accounts edit (or Super Admin) checks, edits, sends. Ask Nexus stays with ticked users only.
Purpose: Every invoice that comes in at the gate is read there and then, and its purchase bill waits in Accounts > Purchase Bills, so Accounts does not upload the bill again after the GRN.
How to:
1. Store saves the gate entry (Bill Type = Invoice) with the invoice photo / PDF as before. Nothing extra to press.
2. Nexus reads the photo in the background and adds the bill to Accounts > Purchase Bills within a few seconds, with its Gate Entry no. and GRN No. Vendor, bill no., bill date and PO come from the gate entry; item lines, HSN, qty, rate, GST, freight and total come from the photo. View opens the gate photo.
3. Items: a bill line takes the Nexus item of the PO (by name, by the PO rate, or by the invoice approver's GRN note "invoice item name → item code"), so Tally gets the Nexus item name.
4. What does not agree is listed in the Tally column after "check:" — GSTIN on the bill vs vendor master, bill no. / date on the photo vs gate entry, qty vs gate entry qty, rate vs PO rate, unit vs item unit, an item that is not a Nexus item, lines + GST + freight vs bill total, IGST / CGST+SGST vs vendor state. Such a bill waits: Accounts presses Edit, corrects, Save bill — that marks it checked. A bill with nothing to check is ready by itself.
5. It can go to Tally only after its GRN is final: until then the Tally column says "waits for the GRN (stage)". After that: Send to Tally / Send all to Tally / auto-sync, as for any purchase bill.
6. That GRN does not go from Accounts > Tally Sync (it shows "goes to Tally from Accounts › Purchase Bills" under All). When the bill is sent, the GRN is marked in Tally too and the task "Tally Entry — GRN …" is done.
Values & status: bill id gb-<gate entry>; scan = reading / done / failed; check = the list of things to look at; checked = saved by Accounts. Read again = reads the photo again with the stronger model.
Effects: Invoice rejected at Invoice Approval → its bill is cancelled by Nexus. Bill no. / date corrected on the gate entry (Amend) → the bill follows. Samples and RGP make no bill. A gate entry saved before this (or when the internet dropped) is picked up by itself within 3 minutes of any Store / Accounts user opening Nexus.
Problems & fixes:
- Bill says "the invoice could not be read" -> photo unclear or AI not reachable -> Read again, or Edit and type it from the photo (✨ Fill from bill needs the AI tick).
- Want the GRN to go from Tally Sync instead (PO rate × accepted qty) -> cancel the bill with ✕ in Purchase Bills; the GRN is then Pending in Tally Sync. It is not made again.
- Bill shows "check: …" though it is right -> Edit, look at it, Save bill.
- Same invoice uploaded by hand with + Upload bill -> refused: "already entered".
Keywords: gate entry bill, invoice scan, inward bill, purchase bill auto, GRN purchase bill, invoice not in purchase bills, bill nahi aaya, scan invoice, tally ready, waits for the GRN

## Accounts > Purchase Bills
Menu: Accounts > Purchase Bills
Who: module `accounts`; Edit (or Super Admin) uploads, edits and sends; AI reading only for users ticked in Ask Nexus › 👥.
Purpose: Enter a vendor bill straight in Accounts (upload the PDF / photo, AI reads it), check it, and send it to TallyPrime as a Purchase voucher — without a GRN.
How to:
1. + Upload bill → 📎 Attach bill (PDF or photo up to 15 MB, kept as it is — no compression). On save the original goes to private storage (bill-files), not into the record; View opens the original.
2. ✨ Fill from bill (AI): vendor (matched to Vendors by GSTIN / name), GSTIN, bill no. and date, PO no., item lines (item, HSN, qty, UOM, rate, GST %), freight and total. "Read again (better)" uses the stronger model.
3c. Vendor address is NOT sent from Nexus: Tally uses the address on its own ledger. For a vendor new to Tally, Nexus makes the ledger with name, GSTIN and state only — open that ledger in Tally once and fetch the details by GSTIN (Tally's own GST portal lookup).
3b. Ship to is fixed: always our company (Settings › company, GSTIN, address). Ledgers: vendor in our state (Haryana) → PURCHASE LOCAL with CGST INPUT + SGST INPUT; vendor in any other state → PURCHASE CENTRAL with IGST INPUT (names in Tally Sync ⚙ Settings; if Tally masters are loaded and a name is not found, the look-alike Tally ledger is used). The vendor address goes on the voucher.
3a. GST: the AI also reads the CGST / SGST / IGST printed on the bill; "GST on bill" shows them and whether Nexus matches. GST type = Auto (by state) / CGST + SGST / IGST — the bill's own split is picked when read; change it if the bill was made on another GSTIN of the company.
3. Check every field. Item = the Tally stock item name (pick a Nexus item from the list, or keep the bill's name). Vendor state decides IGST (other state) or CGST + SGST (same state as the company GSTIN).
4. Total as on bill must match lines + GST + freight within ₹5 (the difference goes to Round Off). Save bill.
4b. GSTR-2B Excel: ⬆ GSTR-2B Excel takes the GSTR-2B / 2A download (columns GSTIN of supplier, Trade/Legal name, Invoice number, Invoice type, Invoice Date, Invoice Value, Place of supply, Reverse Charge, Taxable Value, Integrated / Central / State Tax). Rows of the same invoice (one per tax rate) are added up; a preview shows each invoice, the ledger it goes to and what is left out (already in Nexus, reverse charge, no date). Imported bills are ledger entries (no items): party, PURCHASE LOCAL / CENTRAL with the taxable value, and the tax ledgers; they cannot be edited, only cancelled.
5. On the Tally computer (tick "This computer has Tally"): Send to Tally. "Send all to Tally" sends every pending bill one after another. Or XML → two files for Tally Import (Masters, then Transactions).
Values & status: the vendor's invoice number is the bill's number in Nexus and the voucher number in Tally; Pending / Sent (time, who).
Tally masters (no duplicates): ⬆ Tally masters (Purchase Bills or Tally Sync) takes Tally › E: Export › Masters › All Masters (XML). Then a vendor is matched to its Tally ledger ONLY by GSTIN (unique per business) — no GSTIN match means a new ledger; the name is used only for a vendor with no GSTIN; if the name is already taken by another GSTIN, the new ledger gets ' - <GSTIN>' added. Items are matched by name; the Tally name is used and nothing existing is created again. The form shows "Tally: existing ledger …" or "new ledger will be made". Load the file again after adding masters in Tally. A vendor ledger or item Nexus makes in Tally is added to this list at once (with the GSTIN), so the next bill of that vendor, even spelt differently, uses it. Ledgers from Tally Sync ⚙ Settings: PURCHASE LOCAL / PURCHASE CENTRAL, CGST INPUT / SGST INPUT / IGST INPUT, Freight Inward, Round Off; new vendor ledgers under Sundry Creditors.
Effects: Missing masters are created in Tally first (never altered). A bill whose invoice already has a GRN cannot be saved here (send that GRN from Tally Sync); a GRN whose bill was sent from here shows the reason in Tally Sync and cannot be sent again — no double entry.
Auto-sync: with ⚙ Settings › Auto-sync = Yes, the computer where TallyPrime runs (Nexus open there, "This computer has Tally" ticked) sends every purchase bill and final GRN not yet in Tally by itself every 2 minutes — whoever entered it, from any computer or phone. Only one tab sends; nothing goes twice. One-time set-up only: Tally server on (port 9000), company name in Settings matching Tally, Tally masters uploaded. Daily: keep Tally and the Nexus tab open on that computer.
Problems & fixes:
- "lines do not match the bill total" -> a qty / rate / GST % read wrong -> correct the line or the total.
- "this invoice has GRN …" -> the purchase came through the store -> use Accounts › Tally Sync.
- Fill from bill (AI) not shown -> user not in AI access -> Super Admin ticks the user in Ask Nexus › 👥, or fill by hand.
- Voucher not in Tally -> see Tally Sync problems (Tally open, server on, right company, Educational mode date = 1st).
Keywords: purchase bill, bill upload, invoice upload, accounts entry, bill padhna, tally purchase, purchase voucher, ai bill

## Approvals > Select all (approve together)
Menu: PO Approval, Created BOM, Issuance, Stock Adjustment, Tickets, Vendor requests (and Price Approval / Opening Stock with their own boxes)
Who: whoever can approve that item.
Purpose: Approve many pending items at once.
How to:
1. On the approval list, tick the rows (or "Select all (N)" / the header box).
2. Press Approve selected (N) and confirm. Each one is approved with the screen's own Approve, one after another.
Effects: every rule still applies — a row that fails a rule stays pending and the message says which. Approvals that need something typed (a form or a reason, e.g. Kit approval, Invoice Approval) are done one by one.
Keywords: select all, approve all, bulk approve, ek saath approve, multiple approve

Tally party details: the vendor's name, address (+ city), state, country (India), PIN and GSTIN go to Tally from the Vendor master (matched by GSTIN, else by name) — never from the bill. A bill whose vendor is not in the Vendor master is not sent; add the vendor with + GST se vendor first. A ledger that already exists in Tally is not changed.

## Accounts > Sales Invoices
Menu: Accounts › Sales Invoices
Who: Accounts (send to Tally), Dispatch (submits the dispatch that makes the invoice).
Purpose: The GST tax invoice is made by itself when a dispatch is submitted (Dispatch › + Dispatch).
How to:
1. Before: the customer in CDB needs its GSTIN (Edit › GSTIN › Fetch from GST fills billing name, address, city, state, PIN); the article in Masters › Articles needs its Selling price ₹/pair and HSN.
2. Submit the dispatch. The invoice gets the next number (ZF/INV/2026-27/0001) and goes on the dispatch report and its rows; the invoice person gets a task to check it, send it to Tally and make the e-invoice.
3. Accounts › Sales Invoices: Print, Send to Tally (on the Tally PC). A draft (details missing) says what is missing; fill the master and press Make again.
Effects: rate = article selling price; GST on footwear by price per pair (up to ₹2,500 → 5 %, above → 18 %); CGST+SGST in our state, else IGST; round off to the rupee. Tally gets a Sales voucher (party in Sundry Debtors with GSTIN and address, SALES LOCAL / SALES CENTRAL, CGST/SGST/IGST OUTPUT). E-invoice (IRN) and e-way bill are made in Tally.
Keywords: sales invoice, tax invoice, bill banana, invoice, dispatch invoice, e-invoice

PO to the vendor: when a PO is approved it goes on WhatsApp and by mail (PDF with item photos) to the vendor's email; Purchase Orders › open PO › Mail to vendor sends it again. Every mail to a vendor has the purchase mailbox (Settings email) in CC — added by the server.

PO number links: in Material Tracking, the job card material rows and the item's Purchase orders list, a PO number opens the PO itself (with item photos, Print button) in a popup.

## Accounts > Debit Notes
Menu: Accounts › Debit Notes
Who: Accounts.
Purpose: Debit note to the vendor for short supply, rejected material and rejected excess — made by itself when a GRN is complete.
How to:
1. A completed GRN with short / rejected / rejected-excess qty makes debit note ZF/DN/2026-27/0001 (qty × PO rate + GST); Accounts gets a task.
2. Accounts › Debit Notes: Print, Mail vendor (PDF, purchase in CC), Send to Tally (on the Tally PC; voucher type "Nexus Debit Note").
3. "Make debit notes" makes them for completed GRNs that have none.
Keywords: debit note, short, reject, excess, RTV, vendor deduction

## Accounts > Tally Sync > HSN in Tally
Menu: Accounts › Tally Sync, Purchase Bills, Sales Invoices (Send to Tally on the Tally computer)
Who: Accounts on the Tally computer ("This is the Tally PC" ticked).
Purpose: Stock items go to Tally with their HSN code, so it need not be typed in Tally.
How to:
1. Keep the HSN on the item master (purchase items) or Masters › Articles (sales).
2. Send to Tally: a new stock item is created with its HSN; an item already in Tally without an HSN (as Nexus knows it) gets only the HSN added; an item that already has one is not touched.
Effects: Nexus remembers which items went with an HSN (Tally Sync › masters). There is no Tally Helper any more; entries go from the browser on the Tally computer straight to Tally.
Keywords: hsn tally, hsn missing in tally, tally helper removed

## Task from WhatsApp (Super Admin) — Delegation, To-do, Ask Nexus
Keywords: whatsapp task, delegate on whatsapp, to-do whatsapp, get the date, plan date, Jyoti, hi menu
- A Super Admin, or anyone ticked in Settings → AI access, from the mobile number saved on their Nexus login, to the company WhatsApp number.
- Send **Hi** → Super Admin gets three buttons: **Delegation**, **To-do**, **Ask Nexus**; anyone else with AI access gets **Delegation** and **Ask Nexus**. The mode picked stays for an hour, so several tasks can be sent one after another; "Hi" again brings the menu.
- **Delegation**: write it the normal way, e.g. "Need Beluga details till 6:30 today by Hadmat". The AI reads the task, the doer and the plan date / time. Only what is missing is asked: the doer (type the name in any spelling; when more than one person fits, their names come as buttons) and the date (**Today** or **Get the date**).
- **Get the date** by a Super Admin: the delegation waits (EA › Delegation shows it under "Waiting for the plan date") and Jyoti gets a task "Get the plan date from <doer> for: <task>". When she marks it done she must enter the date; the delegation then gets that plan date and goes to the doer.
- **Get the date** by anyone else: the doer gets the task "Give the plan date for: <task>" with a TAT of 3 working hours (and a mail). At Done they enter the date and the delegation gets it. Not done in time = delayed like any task (score, escalation).
- **Mail**: every delegation mails the doer (WhatsApp, EA, MOM, CEO decision) — at once when it has a date, or when the date gets entered.
- **To-do**: e.g. "Call Bata tomorrow 11 am" goes to the Super Admin's own To-do list. No day in the message → Today / Tomorrow / Other date. No time → 6:00 PM.
- **Ask Nexus**: questions about orders, POs, stock … are answered from Nexus data.
- A message sent without picking a mode gets the menu, and is done in the mode then picked. Type `cancel` to drop a half-done step.
- EA › Delegation lists only delegations people gave (EA, MOM, CEO decision, WhatsApp). Nexus's own tasks (material inwarding, packaging PPT) are not delegations; they stay in My Tasks.

## Payroll Admin / HR tickets in Nexus tasks and score
Keywords: payroll ticket, admin ticket, hr ticket, ticket tat, abhishek, jyoti, ticket score
- Tickets raised in the Payroll app (category ADMIN or HR) come into Nexus every 5 minutes as tasks of their doer.
- Doer: the person the ticket is assigned to in Payroll; if not assigned, ADMIN → ABHISHEK, HR → JYOTI (Settings: hr_tickets.owners).
- TAT: 3 working days from when the ticket is raised, for every priority (Settings: hr_tickets.tat_all).
- Done when the ticket is RESOLVED in Payroll. Resolved after the TAT = Done late, and it counts in the doer's score like any other task.
- Counted from 29-Dec-2026 9:30 AM (go-live). A ticket finished before that is not counted; one still open from before is due from that moment.
- They show on the Home screen task list and My Tasks with source "Payroll ticket" and "Resolve in Payroll" (there is no Done button in Nexus). No Nexus escalation is made for them.

## Find email (Home, every user)
Keywords: email id, mail id, find email, colleague email, contact
- Home → **✉ Find email** (top right; on the phone above the task list). Type a name, department, designation or employee code; the email shows with a **Copy** button and a mail link.

## Super Admin Home → Delegation tab
Keywords: delegation tab, my delegations, delegated tasks status
- Home → Section **Delegation**: the tasks the Super Admins gave (EA, MOM, CEO decision, WhatsApp) — by default every Super Admin's (Pankaj, Kartik, Priyanka), with a "Given by" column; "Given by me" shows only mine. Cards: Given, Done, Done late, Open, Overdue, Waiting for date. "By person" shows each doer's given / done / on-time % / overdue. The task list filters Open / Overdue / Done / All; "All delegations" shows everyone's, not only mine.

## Hold / cancel one job card (not the whole order)
Keywords: cancel job card, hold job card, cancel one colour, order cancel, cancelled order po raise
- Order screen → FMS timeline: every job card has its own **Normal / Urgent / On Hold / Cancel job card** (asks why for Hold and Cancel). The other job cards of the order keep running.
- The bar at the top ("Whole order (all N job cards)") holds or cancels every job card of the order; cancelling a whole order with several job cards asks to confirm.
- A cancelled job card (or order): its FMS tasks stop, its PO Raise tasks go away, its reserved material is free again, and it is not in Net Requirement / Material Tracking. Open POs for it are not cancelled by themselves — the message names them; Purchase cancels or amends them.
- A held job card: its tasks show "On hold" and the hold time is not delay; it comes back when set to Normal again.

## Auto-update and unsaved forms
- A new Nexus version reloads the page by itself only when nothing is being typed or saved and nobody used the screen in the last 2 minutes; otherwise a bar "A new version of Nexus is ready — Reload now" waits for the user.
- Cancelling a job card (or a whole order) also cancels its PO lines: on every open PO only the lines for that job card are closed (the qty not yet received); the other lines of the PO stay. A PO left with nothing received and nothing pending becomes Cancelled. The vendor of an approved PO gets a mail "Item(s) cancelled in Purchase Order …" listing those items, CC Purchase and the brand's merchant. Such lines show "Cancelled (job card)".

## Compound is a consumable
Keywords: compound reserve, compound po, eva compound, consumable
- Items of the Compound category (Settings: consumable_groups) are bought for stock. A job card does not reserve them, they are not in Material Tracking or Net Requirement for the job card, and no "PO Raise" task comes for them. They are issued from stock against the requisition as usual.

## Checklist screen access
- The Checklist screen (Task › Checklist) opens only for whom Access gives it by name: Access › Task › Checklist on a person, designation or department (Super Admin always). Edit there also lets the person add and change checklist tasks. Everyone still sees and marks their own checklist tasks in My Tasks / Home.

## Material Tracking: change vendor (before PO)
- Merchant › Material Tracking: on an item that still has something to order (POB > 0), "✎ Change" next to the vendor changes the job card's vendor for that item (with a reason). Net Requirement and the next PO then go to the new vendor; POs already raised stay as they are.
- Who may: Access › Approvals › "Material Tracking: change the vendor of an item not yet on a PO" (now Chhaya).

## Daily brief
- The daily brief mail and WhatsApp are switched off for everyone (Settings: daily_brief = true would turn them back on).

## PO mail to vendor
- Purchase › Purchase Order → open an approved PO: "✉ Mail to vendor" mails the PO PDF again; next to it "✓ mailed …" or "Mail queued / failed: reason". Mail Log also has "Resend PO" on a PO mail that did not go.

## Stock View cards
- Store › Stock View shows on top: Total Items (in stock, and in the item master), Current Stock Qty (total, split by unit), Inventory Value (stock × approved price; items in stock without a price are counted apart), Total Categories, Low Stock (below the Min Level) and Dead Stock (in stock, no GRN / issue / opening entry for 90 days — Settings dead_stock_days). Click Total Items, Low Stock or Dead Stock to see only those items; when items in stock have no price, click Inventory Value to see them and ask for their price. The list has Value and Last movement columns; CSV has them too.

## Score breakdown settings
- Settings › Score breakdown (Super Admin only): tick / untick Completion, On time, Volume, Consistency; set each one's weight; "Share now" shows the real share. An unticked part is left out of every score and its weight is shared by the rest. "Task types counted in the score" lets a whole task type (Checklist, FMS, Nexus, Delegation …) be left out. Home score bars hide the parts that are off.

## Stock in hand but "Raise PO" still showing
- A job card books (reserves) stock only when it is made. Stock that comes later through Opening Stock used to stay "free" while the job card kept asking for a PO. Now, when opening stock is approved, it is booked at once to open job cards that still have "To order" for that item (earliest Needed By first); the PO task then shows only what is still short. Audit: jc.reserve "from free stock".

## Planned Dispatch Date
- When the O2D step "Planned Dispatch Date" is closed, the date must be today or later (no back date) — the Done dialog and the server-side check both block it. Production Planning already blocked it.
- The date shows on the order page next to each job card ("Planned dispatch: …"). A Super Admin sees "✎ Edit" there: new date + reason; the production plan (if any) is updated too and the change is in the audit (o2d.dispatch_date).

## Doer change on a task
- The delay of a task always belongs to the doer it is assigned to now (from its original plan time). When a step's doer is changed (e.g. Order Printing Dyes CHHAYA → ASHISH), its open ticket moves to the new doer too (ticket history: "Doer changed on the task … ticket moved with it").
- PC score: tickets raised before the PC go-live (29-Dec-2026) that were still open then (not escalated / resolved by then) also give the PC her "Resolve ticket" / "Escalate ticket" tasks; their deadline runs from the go-live (3 working days → end of 31-Dec).

## Hold: delay shown, score not affected
- A task's Delay always shows the full delay (hold time included). Time the task spent on hold does not count: it is not late for the score, overdue counts or new tickets. The Delay cell says e.g. "2d 1h (2d 1h on hold · not counted)". The same task held twice counts its hold time once.

## Payroll tickets deadline
- Every Payroll Admin / HR ticket (last 120 days) is a task of its doer (assigned person, else ADMIN → ABHISHEK, HR → JYOTI), due 3 working days after it was raised — no go-live cut-off. Resolved tickets count as done (on time or late); open ones show as Delayed once past the deadline.
- A late Payroll ticket task also opens a Nexus ticket (escalation) like any other late task — even an old one that is still open — so it shows in Tickets / PC Desk. It closes by itself when the ticket is resolved in Payroll.

## Payroll tickets, grievances, suggestions
- Tasks from Payroll show the ticket's own subject and details (not "Payroll ticket · HR"); Reference shows the number and type (HR ticket / Admin ticket / Grievance / Suggestion).
- Operations › Tickets › Payroll tab: every Payroll ticket, grievance and suggestion with details, raised by, doer, due and status.
- Grievances go to HR (JYOTI) as tasks/tickets (3 working days from raised). Suggestions stay "Not assigned" until a Super Admin presses Assign and picks the doer — then it is that person's task, due 3 working days from the assignment. A Super Admin can Reassign a grievance / suggestion.

## Purchase bill lines = the invoice as written (for Tally)
- A gate / AI-read purchase bill keeps each line exactly as the vendor's invoice has it — item name and unit — and that is what goes to Tally (Tally Sync creates the stock item / unit if missing). It no longer needs a Nexus item: no "not a Nexus item" or "unit on the bill …" checks. The matched Nexus item is only noted (code) and used to compare the PO rate.
- Bill date: the gate entry's date is used. Only a different day or month is raised; a different year alone (e.g. the photo read as 2022) is taken as a reading mistake.

## "Nexus (auto)" in Audit / records
- Work Nexus does by itself in the background (opening tickets, closing FMS steps by rule, reading gate invoices into purchase bills) is saved as "Nexus (auto)", not as the person whose computer happened to run it. The Audit Log shows "on <name>'s computer" under it. Earlier records (before 2-Jan-2027) still show that person's name although they did nothing by hand — e.g. Vijay Verma / Hemant on tickets, FMS repeats and the gate bills.

## Users › Work assigned (give work to someone else)
- Manage Users → open a person: "Work assigned to <DOER>" lists every Task Setup activity (e.g. Material Inwarding), FMS flow step and recurring checklist task set on them, with the count of their open tasks. A Super Admin presses Change on any one and picks the new doer; from then new tasks of that work go to the new person (audit users.work_move). Tasks already made stay with the old doer.

## Login with only a mobile number (no email)
- Manage Users: leave Email empty and Save — Nexus makes the login on the mobile number (inside it is m<mobile>@mobile.zootofashion.com; the list shows "📱 mobile login"). First password = the mobile number.
- The person signs in with WhatsApp OTP (mobile number), or types the mobile number in the email box with the password. No mail is ever sent to that login name (nx-mail drops it). Adding a real email later moves the login to it.

## Photos open on a tap (less data)
- Sample, BOM, job card, gate entry invoice, checklist / task proof and item photos are not downloaded when Nexus opens. Lists and pages show a 📷 icon; tapping it fetches and shows that one photo.
- Print and PDF (job card, BOM print, PO / job card PDF sent by mail or WhatsApp) fetch the photos first, so the printout and the mailed PDF carry them. Gate bill reading fetches the invoice photo by itself.
- Item colour swatches are drawn in the browser from the colours. The opening download fell from about 9–10 MB to about 2.8 MB per person.

## Hold rules (Jan 2027)
- Plan dates and the dispatch date never move because of a hold (the 60-day delivery stays visible; a late order shows late).
- The doer's score does not count any time the task spent on hold — counted from when the task started (its previous step / trigger), not only after its plan date. The Delay column still shows the full delay with "(… on hold · not counted)".
- Order / job card on hold: its "Raise PO" tasks stop (no needless purchase) and it leaves Material Tracking / Net Requirement. On release: free stock is booked to it again (earliest need first) and whoever raises its POs gets a to-do (phone alarm, not scored) listing what is still to order.
- Only the PC or a Super Admin can put an order, job card or task on hold or release it (reason required).
- PC Desk › On hold lists task, order and job card holds; a hold running 7+ days is flagged, and a "On hold for 7+ days" card shows on the Super Admin's and the PC's Home.
