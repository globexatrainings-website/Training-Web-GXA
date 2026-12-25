Training Video Portal (Next.js)
A simple training-video catalogue. Admins add Google Drive video links and thumbnail image links; trainees visit one public URL, choose a part, and watch videos. No video files are uploaded to your website.
Included
Next.js app (App Router)
10 dropdown parts: Part 1 through Part 10
Country and visa filters that search the whole library
Responsive video thumbnail grid
Google Drive embedded playback
Admin login, add, edit and delete video records
Link checker in `/admin` that tests each lesson's thumbnail, video and resources link
Supabase database and authentication
Signed-in trainee viewing; admin-only management
1. Create the Supabase backend
Create a free project at https://supabase.com/.
Open SQL Editor in the Supabase dashboard.
Paste and run, in this order: `supabase/schema.sql`, then `supabase/trainee-auth-migration.sql` (edit the admin email inside it first), then `supabase/progress-migration.sql`. The order and the re-run guarantees are in `supabase/README.md`.
Open Authentication → Providers / Sign In and disable public email sign-ups.
Open Authentication → Users and create your admin email and password manually.
Open Project Settings → API and copy the Project URL and anon/public key.
Row-level security lets signed-in trainees read the library and limits every write to the accounts listed in `portal\_admins`. Keep public sign-ups disabled.
2. Configure the website
Copy `.env.example` to `.env.local`.
Fill in the Supabase values:
```env
NEXT\_PUBLIC\_SUPABASE\_URL=https://YOUR-PROJECT.supabase.co
NEXT\_PUBLIC\_SUPABASE\_ANON\_KEY=YOUR\_SUPABASE\_ANON\_KEY
```
One server-only variable is required for the trainee account panel and for quiz grading. Add it to `.env.local` locally and to the hosting environment when deployed — never prefix it with `NEXT\_PUBLIC\_`:
```env
SUPABASE\_SERVICE\_ROLE\_KEY=your-service-role-key
```
It is read only by `app/api/admin/trainees/route.ts` and `app/api/quiz/attempt/route.ts`.
Trainee accounts
The homepage requires a signed-in trainee. Accounts are Supabase email/password users: invite them from the Trainee accounts panel on `/admin`, or create them by hand in Authentication > Users. Keep public sign-ups disabled.
Each opened lesson is recorded against the trainee's account in `lesson\_progress`, and `/admin` shows a completion view. Classes and policies are in `supabase/README.md`.
3. Run locally
Install Node.js 20.9 or newer, then run:
```bash
npm install
npm run dev
```
Open http://localhost:3000. Admin page: http://localhost:3000/admin.
4. Upload to GitHub and deploy
Create a new public or private GitHub repository.
Upload the contents of this folder (not the ZIP file itself).
In https://vercel.com/, import that GitHub repository.
In Vercel project settings, add the environment variables from `.env.local` (the two Supabase values plus `SUPABASE\_SERVICE\_ROLE\_KEY`).
Deploy. Vercel will detect Next.js automatically.
Open the deployed URL and test `/admin` and the trainee homepage.
Important: GitHub Pages does not run a Next.js server app with this setup. Use Vercel (recommended) or another host that supports Next.js.
5. Add a video
In Google Drive, open the video and choose Share → General access → Anyone with the link → Viewer.
Copy the video link.
Share the thumbnail image with the same Viewer access and copy its image link. A direct image URL such as `https://drive.google.com/uc?export=view\&id=FILE\_ID` is usually suitable.
Visit your deployed site at `/admin` and sign in.
Enter title, part, video link and thumbnail link. Optional: add a Resources link (PDF, checklist or folder) to show it under the video. Click Add video.
The portal converts common Google Drive `/file/d/FILE\_ID/view` links into an embedded `/preview` player URL.
Notes and limitations
A part has no lesson limit. Its lessons show in part order, then by position, then by upload date.
The portal stores links and metadata in Supabase; the video files remain in Google Drive.
Anyone with the public portal URL can view the catalogue. Anyone who obtains a Drive link may also be able to access that Drive file, because Drive sharing is set to “Anyone with the link”.
Google Drive preview playback may be affected by Google account, file-size, playback, or bandwidth restrictions. Test with an incognito browser before sharing with trainees.
Trainee accounts, per-account lesson progress and transcript search are included. Quiz generation is available in `/admin`; the quiz is currently hidden from trainees, and `app/api/quiz/attempt/route.ts` grades it on the server when it returns.
