const express = require("express");
const app = express();
require("dotenv").config();
const cors = require("cors");
const nodemailer = require("nodemailer");
const cookieParser = require("cookie-parser");
const { MongoClient, ServerApiVersion, ObjectId } = require("mongodb");
const jwt = require("jsonwebtoken");
const stripe = require("stripe")(process.env.STRIPE_SECRET_KEY);

const port = process.env.PORT || 8000;

// middleware
const corsOptions = {
  origin: ["http://localhost:5173", "http://localhost:5174"],
  credentials: true,
  optionSuccessStatus: 200,
};
app.use(cors(corsOptions));
app.use(express.json());
app.use(cookieParser());

// send email   stayvista  pass:wgmt ocqw btbd opqe
const sendEmail = (emailaddress, emailData) => {
  const transporter = nodemailer.createTransport({
    service: "gmail",
    host: "smtp.gmail.com",
    port: 587,
    secure: false, // use STARTTLS (upgrade connection to TLS after connecting)
    auth: {
      user: process.env.TRANSPORT_EMAIL,
      pass: process.env.TRANSPORT_PASS,
    },
  });

  const mailbody = {
    from: `"stayvista" <${process.env.TRANSPORT_EMAIL}>`, // sender address
    to: emailaddress, // list of recipients
    subject: emailData.subject, // subject line
    html: emailData.message, // HTML body
  };

  // verify transporter
  transporter.sendMail(mailbody, (error, info) => {
    if (error) {
      console.log(error);
    } else {
      console.log("Email Sent" + info.response);
    }
  });
};

// Verify Token Middleware
const verifyToken = async (req, res, next) => {
  const token = req.cookies?.token;
  // console.log(token);
  if (!token) {
    return res.status(401).send({ message: "unauthorized access" });
  }
  jwt.verify(token, process.env.ACCESS_TOKEN_SECRET, (err, decoded) => {
    if (err) {
      return res.status(401).send({ message: "unauthorized access" });
    }
    req.user = decoded;
    next();
  });
};

// const uri = `mongodb+srv://${process.env.DB_USER}:${process.env.DB_PASS}@main.mq0mae1.mongodb.net/?retryWrites=true&w=majority&appName=Main`

const uri = `mongodb+srv://${process.env.DB_USER}:${process.env.DB_PASS}@cluster1.7i4ix.mongodb.net/?appName=Cluster1`;

const client = new MongoClient(uri, {
  serverApi: {
    version: ServerApiVersion.v1,
    strict: true,
    deprecationErrors: true,
  },
});

async function run() {
  try {
    const db = client.db("stayvista");
    const roomscollections = db.collection("rooms");
    const usersCollections = db.collection("users");
    const bookingCollections = db.collection("bookings");

    // verify admin Middleware
    const verifyAdmin = async (req, res, next) => {
      const user = req.user;
      const query = { email: user?.email };
      const result = await usersCollections.findOne(query);
      console.log(result?.role);
      if (!result || result?.role !== "admin")
        return res.send(401).send({ message: "unauthorized access" });
      next();
    };
    // verify host Middleware
    const verifyHost = async (req, res, next) => {
      const user = req.user;
      const query = { email: user?.email };
      const result = await usersCollections.findOne(query);

      if (!result || result?.role !== "host") {
        return res.send(401).send({ message: "unauthorized access" });
      }

      next();
    };

    //get all rooms for db
    app.get("/rooms", async (req, res) => {
      const category = req.query.category;
      let query = {};
      if (category && category !== "null") query = { category };
      const result = await roomscollections.find(query).toArray();
      res.send(result);
    });

    //  update a user Role
    app.patch("/users/update/:email", async (req, res) => {
      const email = req.params.email;
      const user = req.body;
      const query = { email };
      const updatedDoc = {
        $set: { ...user, timestamp: Date.now() },
      };
      const result = await usersCollections.updateOne(query, updatedDoc);
      res.send(result);
    });

    //get a single room db using id
    app.get("/room/:id", async (req, res) => {
      const id = req.params.id;
      const query = { _id: new ObjectId(id) };
      const result = await roomscollections.findOne(query);
      res.send(result);
    });

    //save a room data in DB
    app.post("/room", verifyToken, verifyHost, async (req, res) => {
      const roomData = req.body;
      const result = await roomscollections.insertOne(roomData);
      res.send(result);
    });

    //update room data
    app.put("/room/update/:id", verifyToken, verifyHost, async (req, res) => {
      const id = req.params.id;
      const roomData = req.body;
      const query = { _id: new ObjectId(id) };
      const updatedDoc = {
        $set: roomData,
      };

      const result = await roomscollections.updateOne(query, updatedDoc);
      res.send(result);
    });

    //save a booking data in DB
    app.post("/booking", verifyToken, async (req, res) => {
      const bookingData = req.body;
      const result = await bookingCollections.insertOne(bookingData);

      //send email to suest
      sendEmail(bookingData?.guest?.email, {
        subject: "Booking Successfully",
        message: `succesfully Book Stayvista , ${bookingData.transactionId}`,
      });
      //send email to host
      sendEmail(bookingData?.host?.email, {
        subject: "your room got booked!",
        message: `Get ready welcome  , ${bookingData.guest.name}`,
      });

      res.send(result);
    });
     

    //update room status
    app.patch("/room/status/:id", async (req, res) => {
      const id = req.params.id;
      const status = req.body.status;
      //change room availaibility status
      const query = { _id: new ObjectId(id) };
      const updatedDoc = {
        $set: { booked: status },
      };
      const result = await roomscollections.updateOne(query, updatedDoc);
      res.send(result);
    });

    // get all booking for a guest
    app.get("/my-bookings/:email", verifyToken, async (req, res) => {
      const email = req.params.email;
      const query = { "guest.email": email };
      const result = await bookingCollections.find(query).toArray();
      res.send(result);
    });

    // get all booking for a Host
    app.get(
      "/manage-bookings/:email",
      verifyToken,
      verifyHost,
      async (req, res) => {
        const email = req.params.email;
        const query = { "host.email": email };
        const result = await bookingCollections.find(query).toArray();
        res.send(result);
      },
    );

    // delete a bookings
    app.delete("/booking/:id", verifyToken, async (req, res) => {
      const id = req.params.id;
      const query = { _id: new ObjectId(id) };
      const result = await bookingCollections.deleteOne(query);
      res.send(result);
    });

    //get all room for host
    app.get(
      "/my-listings/:email",
      verifyToken,
      verifyHost,
      async (req, res) => {
        const email = req.params.email;
        let query = { "host.email": email };
        const result = await roomscollections.find(query).toArray();
        res.send(result);
      },
    );

    //delete a room
    app.delete("/room/:id", verifyToken, verifyHost, async (req, res) => {
      const id = req.params.id;
      const query = { _id: new ObjectId(id) };
      const result = await roomscollections.deleteOne(query);
      res.send(result);
    });

    // admin statistics verifyToken,verifyAdmin,
    app.get("/admin-stat", verifyToken, verifyAdmin, async (req, res) => {
      const bookingDeatils = await bookingCollections
        .find(
          {},
          {
            projection: {
              date: 1,
              price: 1,
            },
          },
        )
        .toArray();
      const totalUsers = await usersCollections.countDocuments();
      const totalRooms = await roomscollections.countDocuments();
      const totalPrice = bookingDeatils.reduce(
        (sum, booking) => sum + booking.price,
        0,
      );

      //         [
      //   ['Day', 'Sales'],
      //   ['9/5', 1000],
      //   ['10/2', 1170],
      //   ['11/1', 660],
      //   ['12/3', 1030],
      // ]
      const chartData = bookingDeatils.map((booking) => {
        const day = new Date(booking.date).getDate();
        const month = new Date(booking.date).getMonth() + 1;
        const data = [`${day}/${month}`, booking?.price];
        return data;
      });
      chartData.unshift(["Day", "Sales"]);
      // chartData.splice(0, 0, ['Day', 'Sales']);
      // console.log(chartData);
      // console.log(bookingDeatils);
      res.send({
        totalUsers,
        totalRooms,
        totalBookings: bookingDeatils.length,
        totalPrice,
        chartData,
      });
    });

    // host staticis
    app.get("/host-stat", verifyToken, verifyHost, async (req, res) => {
      const { email } = req.user;
      const bookingDeatils = await bookingCollections
        .find(
          { "host.email": email },
          {
            projection: {
              date: 1,
              price: 1,
            },
          },
        )
        .toArray();
      const totalRooms = await roomscollections.countDocuments({
        "host.email": email,
      });

      const totalPrice = bookingDeatils.reduce(
        (sum, booking) => sum + booking.price,
        0,
      );

      const { timestamp } = await usersCollections.findOne(
        { email },
        { projection: { timestamp: 1 } },
      );

      const chartData = bookingDeatils.map((booking) => {
        const day = new Date(booking.date).getDate();
        const month = new Date(booking.date).getMonth() + 1;
        const data = [`${day}/${month}`, booking?.price];
        return data;
      });
      chartData.unshift(["Day", "Sales"]);
      // chartData.splice(0, 0, ['Day', 'Sales']);
      // console.log(chartData);
      // console.log(bookingDeatils);
      res.send({
        totalRooms,
        totalBookings: bookingDeatils.length,
        totalPrice,
        chartData,
        hostSince: timestamp,
      });
    });
    // guest staticis
    app.get("/guest-stat", verifyToken, async (req, res) => {
      const { email } = req.user;
      const bookingDeatils = await bookingCollections
        .find(
          { "guest.email": email },
          {
            projection: {
              date: 1,
              price: 1,
            },
          },
        )
        .toArray();

      const totalPrice = bookingDeatils.reduce(
        (sum, booking) => sum + booking.price,
        0,
      );

      const { timestamp } = await usersCollections.findOne(
        { email },
        { projection: { timestamp: 1 } },
      );

      const chartData = bookingDeatils.map((booking) => {
        const day = new Date(booking.date).getDate();
        const month = new Date(booking.date).getMonth() + 1;
        const data = [`${day}/${month}`, booking?.price];
        return data;
      });
      chartData.unshift(["Day", "Sales"]);
      // chartData.splice(0, 0, ['Day', 'Sales']);
      // console.log(chartData);
      // console.log(bookingDeatils);
      res.send({
        totalBookings: bookingDeatils.length,
        totalPrice,
        chartData,
        guestSince: timestamp,
      });
    });

    // auth related api
    app.post("/jwt", async (req, res) => {
      const user = req.body;
      const token = jwt.sign(user, process.env.ACCESS_TOKEN_SECRET, {
        expiresIn: "365d",
      });
      res
        .cookie("token", token, {
          httpOnly: true,
          secure: process.env.NODE_ENV === "production",
          sameSite: process.env.NODE_ENV === "production" ? "none" : "strict",
        })
        .send({ success: true });
    });
    // Logout
    app.get("/logout", async (req, res) => {
      try {
        res
          .clearCookie("token", {
            maxAge: 0,
            secure: process.env.NODE_ENV === "production",
            sameSite: process.env.NODE_ENV === "production" ? "none" : "strict",
          })
          .send({ success: true });
        console.log("Logout successful");
      } catch (err) {
        res.status(500).send(err);
      }
    });

    // create-payment-intent
    app.post("/create-payment-intent", verifyToken, async (req, res) => {
      const price = req.body.price;
      const priceInCent = parseFloat(price) * 100;

      if (!price || priceInCent < 1) return;
      //generate clientSecret
      const { client_secret } = await stripe.paymentIntents.create({
        amount: priceInCent,
        currency: "usd",
        automatic_payment_methods: {
          enabled: true,
        },
      });
      //send client secret as response
      res.send({ clientSecret: client_secret });
    });

    //save user data in Db
    app.put("/user", async (req, res) => {
      const user = req.body;
      const query = { email: user?.email };
      const isExits = await usersCollections.findOne(query);
      //status change er jonno extra kaj ========== host hote chai
      if (isExits) {
        if (user.status === "Requested") {
          //if existing user try change this role
          const result = await usersCollections.updateOne(query, {
            $set: { status: user?.status },
          });
          return res.send(result);
        } else {
          //if user existing user login again
          return res.send(isExits);
        }
      }

      // jokon first login hoi tkn kaj
      // =============================
      // save user for the first time
      const options = { upsert: true };
      const updatedDoc = {
        $set: {
          ...user,
          timestamp: Date.now(),
        },
      };
      const result = await usersCollections.updateOne(
        query,
        updatedDoc,
        options,
      );
      res.send(result);
      // welcome new user 
        sendEmail(user?.email, {
        subject: "Welcome to stayVista",
        message: `Browse and Book rooms`,
      });
    });

    //get a user info by email from db
    app.get("/users/:email", async (req, res) => {
      const email = req.params.email;
      const result = await usersCollections.findOne({ email });
      res.send(result);
    });

    // Get all users data show in admin in Database
    app.get("/users", verifyToken, verifyAdmin, async (req, res) => {
      const result = await usersCollections.find().toArray();
      res.send(result);
    });

    // Send a ping to confirm a successful connection
    await client.db("admin").command({ ping: 1 });
    console.log(
      "Pinged your deployment. You successfully connected to MongoDB!",
    );
  } finally {
    // Ensures that the client will close when you finish/error
  }
}
run().catch(console.dir);

app.get("/", (req, res) => {
  res.send("Hello from StayVista Server..");
});

app.listen(port, () => {
  console.log(`StayVista is running on port ${port}`);
});
